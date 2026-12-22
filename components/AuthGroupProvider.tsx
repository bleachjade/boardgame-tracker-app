"use client";

import "@/lib/i18n"; // Initializes multi-language support
import i18n from "@/lib/i18n";
import { createContext, useCallback, useContext, useEffect, useState, useRef } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { collection, query, where, onSnapshot, getDocs, addDoc, serverTimestamp, doc, setDoc } from "firebase/firestore";
import { useConfirm } from "@/components/ConfirmDialog";
import { Group, UserProfile } from "@/lib/types";

type AuthContextType = {
  user: User | null;
  userProfile: UserProfile | null;
  userNickname: string;
  loading: boolean;
  activeGroup: Group | null;
  setActiveGroup: (group: Group | null) => void;
  userGroups: Group[];
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

const IS_DEV = process.env.NODE_ENV === "development";
const DEV_USER = { uid: "dev-user", email: "dev@local.test", displayName: "Dev User" } as unknown as User;
const DEV_PROFILE: UserProfile = {
  uid: "dev-user",
  nickname: "Dev",
  email: "dev@local.test",
  isCouple: false,
  partnerId: null,
  friendsList: [],
  createdAt: null,
};

export function AuthGroupProvider({ children }: { children: React.ReactNode }) {
  if (IS_DEV) {
    return (
      <AuthContext.Provider value={{
        user: DEV_USER,
        userProfile: DEV_PROFILE,
        userNickname: "Dev",
        loading: false,
        activeGroup: null,
        setActiveGroup: () => {},
        userGroups: [],
      }}>
        {children}
      </AuthContext.Provider>
    );
  }
  return <AuthGroupProviderInner>{children}</AuthGroupProviderInner>;
}

function AuthGroupProviderInner({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userNickname, setUserNickname] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [userGroups, setUserGroups] = useState<Group[]>([]);
  const [activeGroup, setActiveGroup] = useState<Group | null>(null);
  const hasInitialized = useRef(false);
  const { confirm, confirmDialog } = useConfirm();

  const askNickname = useCallback(async (message: string): Promise<string> => {
    const result = await confirm({
      message,
      input: { placeholder: i18n.t("profile.nicknamePlaceholder"), required: true },
      confirmLabel: i18n.t("common.save"),
    });
    return typeof result === "string" ? result.trim() : "";
  }, [confirm]);

  // When the signed-in account changes (login, logout, account switch), drop all
  // per-account state during render — effects must not reset state synchronously.
  const currentUid = user?.uid ?? null;
  const [prevUid, setPrevUid] = useState<string | null>(null);
  if (currentUid !== prevUid) {
    setPrevUid(currentUid);
    setUserProfile(null);
    setUserNickname("");
    setUserGroups([]);
    setActiveGroup(null);
  }

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribeAuth();
  }, []);

  // Keep <html lang> in sync with the selected language (a11y + font shaping)
  useEffect(() => {
    const syncLang = (lng: string) => { document.documentElement.lang = lng; };
    syncLang(i18n.language);
    i18n.on("languageChanged", syncLang);
    return () => { i18n.off("languageChanged", syncLang); };
  }, []);

  // 1. LIVE PROFILE LISTENER: Auto-updates if a partner links to you!
  useEffect(() => {
    if (!user) return;

    const userDocRef = doc(db, "users", user.uid);
    const unsubProfile = onSnapshot(userDocRef, async (docSnap) => {
      if (!docSnap.exists()) {
        // Initialization for brand new accounts.
        // Cancel must never loop forever (it froze the whole app before).
        let nick = await askNickname(i18n.t("profile.enterNickname"));
        if (!nick) nick = await askNickname(i18n.t("profile.nicknameRequired"));
        const fallback = user.displayName?.trim() || user.email?.split("@")[0] || "Player";
        const nickname = nick || fallback;

        await setDoc(userDocRef, {
          uid: user.uid,
          nickname,
          email: user.email?.toLowerCase() || "",
          isCouple: false,
          partnerId: null,
          friendsList: [],
          createdAt: serverTimestamp()
        });
      } else {
        const data = docSnap.data() as UserProfile;
        setUserProfile({ ...data, id: docSnap.id });
        setUserNickname(data.nickname);
        
        // Safety Backfill: Add missing couple fields to older accounts
        if (data.isCouple === undefined) {
          await setDoc(userDocRef, { isCouple: false, partnerId: null, friendsList: data.friendsList || [] }, { merge: true });
        }
      }
    });

    return () => unsubProfile();
  }, [user, askNickname]);

  // 2. Default System Groups
  useEffect(() => {
    if (!user) return;
    const checkDefaults = async () => {
      if (hasInitialized.current) return;
      const q = query(collection(db, "groups"), where("ownerId", "==", user.uid), where("isSystem", "==", true));
      const snap = await getDocs(q);

      // Create only the system groups this account is missing, so existing
      // users also get newly introduced defaults (e.g. "Pre-owned").
      const existingNames = new Set(snap.docs.map((d) => String(d.data().name || "").toLowerCase()));
      const missing = ['Owned', 'Want to buy', 'Pre-ordered', 'Pre-owned'].filter((name) => !existingNames.has(name.toLowerCase()));
      if (missing.length === 0) return;

      hasInitialized.current = true; // LOCK THE GATES

      for (const name of missing) {
        await addDoc(collection(db, "groups"), { name, ownerId: user.uid, members: [user.email || user.uid], isSystem: true, createdAt: serverTimestamp() });
      }
    };
    checkDefaults();
  }, [user]);

  // 3. Listen to Groups
  useEffect(() => {
    if (!user) return;
    const identifier = user.email || user.uid;
    const q = query(collection(db, "groups"), where("members", "array-contains", identifier));
    const unsubscribeGroups = onSnapshot(q, (snapshot) => {
      const groups = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Group));
      groups.sort((a, b) => (b.isSystem ? 1 : 0) - (a.isSystem ? 1 : 0));
      setUserGroups(groups);
    });
    return () => unsubscribeGroups();
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, userProfile, userNickname, loading, activeGroup, setActiveGroup, userGroups }}>
      {children}
      {confirmDialog}
    </AuthContext.Provider>
  );
}

export const useAuthGroup = () => useContext(AuthContext);