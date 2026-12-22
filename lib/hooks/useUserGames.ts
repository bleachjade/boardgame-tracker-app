"use client";

import { useState, useEffect, useRef } from "react";
import { collection, query, where, onSnapshot, doc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Game } from "@/lib/types";

interface UseUserGamesOptions {
  user: { uid: string } | null;
  userProfile: { isCouple?: boolean; partnerId?: string | null } | null;
  activeGroup: { id: string } | null;
  /** Wait until auth-dependent settings are ready before subscribing. */
  enabled?: boolean;
  isDev?: boolean;
  devGames?: Game[];
}

const EMPTY_GAMES: Game[] = [];
const GAMES_PER_BATCH = 24;

type BggDetail = { bggId?: string | number; rating?: string | number; weight?: string | number };

export function useUserGames({ user, userProfile, activeGroup, enabled = true, isDev = false, devGames = EMPTY_GAMES }: UseUserGamesOptions) {
  const [games, setGames] = useState<Game[]>(isDev ? devGames : []);
  const [loading, setLoading] = useState(!isDev);
  const [ratingsPending, setRatingsPending] = useState<Set<string>>(new Set());
  const backfilledIds = useRef<Set<string>>(new Set());
  const partnerId = userProfile?.isCouple ? userProfile.partnerId ?? null : null;

  useEffect(() => {
    // In dev the mock games are already the initial state; don't touch state here.
    if (isDev) return;
    if (!user || !enabled) return;

    const targetUids = [user.uid, ...(partnerId ? [partnerId] : [])];
    const q = activeGroup === null
      ? query(collection(db, "userGames"), where("userId", "in", targetUids))
      : query(collection(db, "userGames"), where("groupIds", "array-contains", activeGroup.id));

    const unsub = onSnapshot(
      q,
      (snap) => {
        // Keep locally fetched rating/weight when the server copy doesn't have it
        // yet (the cache-first snapshot can otherwise wipe the backfill).
        setGames((prev) => {
          const localById = new Map(prev.map((game) => [game.id, game]));
          return snap.docs.map((entry) => {
            const incoming = { id: entry.id, ...entry.data() } as Game;
            const local = localById.get(entry.id);
            if (local) {
              if (!(Number.parseFloat(incoming.rating || "") > 0) && Number.parseFloat(local.rating || "") > 0) incoming.rating = local.rating;
              if (!(Number.parseFloat(incoming.weight || "") > 0) && Number.parseFloat(local.weight || "") > 0) incoming.weight = local.weight;
            }
            return incoming;
          });
        });
        setLoading(false);
      },
      (error) => {
        console.error("Failed to load user games:", error);
        setGames([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [user, partnerId, activeGroup, enabled, isDev, devGames]);

  // Fetch and persist BGG rating/weight for games saved before those fields existed.
  useEffect(() => {
    if (isDev || !user) return;

    const missingIds = Array.from(new Set(
      games
        .filter((game) => game.bggId && (
          !(Number.parseFloat(game.rating || "") > 0) ||
          !(Number.parseFloat(game.weight || "") > 0)
        ))
        .map((game) => String(game.bggId))
        .filter((id) => !backfilledIds.current.has(id))
    ));
    if (missingIds.length === 0) return;

    missingIds.forEach((id) => backfilledIds.current.add(id));
    setRatingsPending((prev) => new Set([...prev, ...missingIds]));

    (async () => {
      const details: Record<string, { rating?: string; weight?: string }> = {};

      for (let i = 0; i < missingIds.length; i += GAMES_PER_BATCH) {
        const chunk = missingIds.slice(i, i + GAMES_PER_BATCH);
        let loaded = false;
        // BGG rate-limits bursts; retry a failed chunk once before giving up.
        for (let attempt = 0; attempt < 2 && !loaded; attempt++) {
          try {
            const res = await fetch(`/api/bgg?ids=${chunk.join(',')}&light=1`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data: unknown = await res.json();
            if (!Array.isArray(data)) throw new Error("Unexpected payload");
            data.forEach((raw) => {
              const item = raw as BggDetail;
              if (!item?.bggId) return;
              const rating = Number.parseFloat(String(item.rating ?? "")) > 0 ? String(item.rating) : undefined;
              const weight = Number.parseFloat(String(item.weight ?? "")) > 0 ? String(item.weight) : undefined;
              if (rating || weight) details[String(item.bggId)] = { rating, weight };
            });
            loaded = true;
          } catch {
            if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }
        // Allow a later run to retry ids that never loaded.
        if (!loaded) chunk.forEach((id) => backfilledIds.current.delete(id));
      }

      setRatingsPending((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(prev);
        missingIds.forEach((id) => next.delete(id));
        return next;
      });

      if (Object.keys(details).length === 0) return;

      // Show immediately, then persist so the next session doesn't refetch.
      setGames((prev) => prev.map((game) => {
        const detail = details[String(game.bggId)];
        if (!detail) return game;
        const next = { ...game };
        if (detail.rating && !(Number.parseFloat(game.rating || "") > 0)) next.rating = detail.rating;
        if (detail.weight && !(Number.parseFloat(game.weight || "") > 0)) next.weight = detail.weight;
        return next;
      }));

      try {
        const batch = writeBatch(db);
        games.forEach((game) => {
          const detail = details[String(game.bggId)];
          if (!detail) return;
          const patch: Record<string, string> = {};
          if (detail.rating && !(Number.parseFloat(game.rating || "") > 0)) patch.rating = detail.rating;
          if (detail.weight && !(Number.parseFloat(game.weight || "") > 0)) patch.weight = detail.weight;
          if (Object.keys(patch).length > 0) batch.update(doc(db, "userGames", game.id), patch);
        });
        await batch.commit();
      } catch { /* read-only group games keep the local values */ }
    })();
  }, [games, user, isDev]);

  return { games, loading, ratingsPending };
}
