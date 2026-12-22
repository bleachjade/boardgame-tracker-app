"use client";

import { useState, useEffect } from "react";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { GamePlay } from "@/lib/types";
import { dedupePlays } from "@/lib/plays";

export function usePlayCounts(
  user: { uid: string } | null,
  userProfile: { isCouple?: boolean; partnerId?: string | null } | null,
  enabled = true,
  isDev = false
) {
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(!isDev);
  const partnerId = userProfile?.isCouple ? userProfile.partnerId ?? null : null;

  useEffect(() => {
    // In dev no plays are loaded; don't touch state here.
    if (isDev) return;
    if (!user || !enabled) return;

    const targetUids = [user.uid, ...(partnerId ? [partnerId] : [])];
    const q = query(collection(db, "gamePlays"), where("userId", "in", targetUids));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const counts: Record<string, number> = {};
        // Shared copies of the same match must not count twice.
        dedupePlays(snapshot.docs.map((play) => ({ id: play.id, ...play.data() } as GamePlay))).forEach((play) => {
          if (play.bggId == null) return;
          const key = String(play.bggId);
          counts[key] = (counts[key] || 0) + 1;
        });
        setPlayCounts(counts);
        setLoading(false);
      },
      (error) => {
        console.error("Failed to load game play counts:", error);
        setPlayCounts({});
        setLoading(false);
      }
    );

    return () => unsub();
  }, [user, partnerId, enabled, isDev]);

  return { playCounts, loading };
}
