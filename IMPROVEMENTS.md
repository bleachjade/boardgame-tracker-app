# Improvements

## Audit notes
- Stack: Next.js 16 App Router, React 19, TS strict, Tailwind 4, Firebase Auth/Firestore, i18next (en/th), Jest.
- Main UX surface: `app/page.tsx` (large client shell), `components/GameCard.tsx`, `components/modals/*`, `components/views/*`.
- Dev-only mock auth/games already added (local only) to unblock UI work without Google Auth.

## Phase 1 — Quick wins (high impact / low risk)
- [x] Fix game-details gallery carousel hanging on skeleton: add fetch timeout/abort (client + `/api/bgg-images`) and hide skeleton when request fails/empty.
- [x] Make Search modal player-count placeholder translatable (en/th) instead of hardcoded.
- [x] Add/confirm accessible labels for icon-only controls (view mode toggle, mobile nav log button already labeled) where missing.
- [x] Improve library empty state with clear CTA (open search).

## Phase 2 — UX/UI polish
- [x] Make game cards keyboard-focusable/activatable (Enter/Space) and visible focus styles.
- [~] Partial: improved library empty state + gallery loading fallback; full view audit left for follow-up.
- [~] Partial: added clear empty-state CTA and larger/focusable card actions; deeper mobile table flow left for follow-up.

## Phase 3 — Feature/perf upgrades
- [ ] Reduce avoidable client work in large `app/page.tsx` (split/state colocation) if safe.
- [x] Ran existing Jest suite (106 pass); no new logic unit added (changes are UI/timeout guards).

## Notes / trade-offs
- Dev mock mode bypasses Firebase auth/data by design (`NODE_ENV=development` only); mutating actions may still hit Firestore if used.
- Gallery "carousel" depends on BGG gallery API returning images; when it returns none, UI now falls back cleanly to the main cover (no infinite skeleton).
