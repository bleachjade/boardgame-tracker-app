# Project Context (Boardgame Tracker)

Concise map of the codebase so future agents don't need to re-read every file.

## Stack / Runtime
- Next.js 16.2 (App Router) + React 19 + TypeScript 5 (`strict`), Tailwind CSS 4.
- Firebase Auth (Google sign-in) + Firestore (client SDK) with persistent local cache (`persistentMultipleTabManager`) in `lib/firebase.ts`.
- i18n: `react-i18next` + `i18next-browser-languagedetector`, resources inline in `lib/i18n.ts` (en/th).
- UI/toast/icons: `lucide-react`, `react-hot-toast`, `@lottiefiles/dotlottie-react` (loading cat), `canvas-confetti`.
- External: BoardGameGeek XML/JSON APIs (proxied via Next route handlers), Google Gemini (`@google/genai`) for rule Q&A.
- Tests: Jest 29 + ts-jest + Testing Library (`npm test` / `npm run test:coverage`). CI: `.github/workflows/test.yml` runs coverage on push/PR to `main` and uploads to Codecov.

## App Structure
- `app/layout.tsx`: root layout, mounts `AuthGroupProvider`, `Toaster`, Vercel Analytics/SpeedInsights. Exports `metadata`/`viewport`.
- `app/page.tsx` (`"use client"`): main single-page app (large). Owns top-level view state (`library|recommendations|analytics|friends|events`), theme, filters/sort/view mode (persisted to `localStorage`), lazy-rendered game grid, and modal state. Heavy views/modals are `next/dynamic` with `ssr:false`.
- `app/invite/[id]/page.tsx`: public guest game-night invite page (no auth). Reads/writes `gameNights/{id}` directly; guest identity stored as `guest_name_<eventId>` in localStorage.
- `app/globals.css`: global styles.
- `app/api/*/route.ts`: server route handlers (BGG proxies + Gemini rule bot + image proxy).

## Core State / Data Flow
- `components/AuthGroupProvider.tsx` is the real auth/context provider (used by layout). It:
  - listens to Firebase auth state;
  - syncs `<html lang>` with i18n language;
  - listens to `users/{uid}` doc (creates profile on first login; prompts for nickname, falls back to displayName/email/`Player`); backfills missing couple fields for old accounts;
  - ensures default system groups (`Owned`, `Want to buy`, `Pre-ordered`) exist for owner;
  - listens to groups where `members` array contains user email/uid;
  - exposes `{ user, userProfile, userNickname, loading, activeGroup, setActiveGroup, userGroups }`.
- `lib/hooks/useAuthState.ts` exists but is NOT the one mounted by the app (AuthGroupProvider contains the equivalent logic). Keep in mind if refactoring.
- `app/page.tsx` fetches `userGames` via Firestore `onSnapshot`:
  - personal library view (`activeGroup === null`): games where `userId in [uid, partnerId?]`.
  - group view: games where `groupIds` array-contains `activeGroup.id`.
- `app/page.tsx` also listens to `gamePlays` for the user (+ partner if coupled) to compute per-`bggId` play counts.
- `app/page.tsx` backfills missing BGG ratings for games lacking `rating` by calling `/api/bgg?ids=...` in chunks of 20 (tracks requested ids in a ref to avoid repeats).

## Firestore Collections (inferred)
- `users` (`UserProfile`): `uid, nickname, email(lowercased), isCouple, partnerId, friendsList[], createdAt`.
- `groups` (`Group`): `name, ownerId, members[] (emails/uid), isSystem, createdAt`.
- `userGames` (`Game`): per-user library entry; key fields include `bggId, name, image, year, min/maxPlayers, playTime..., minAge, description, description_th?, weight, categories, mechanics, bestPlayers, communityAge, dimensions, isExpansion, baseGameId, groupIds[], userId, ownerNickname, addedAt, pricePaid?, rating?, rank?, isPinned?`.
- `gamePlays` (`GamePlay`): `gameId, bggId, gameName, players[{name,score,rawExpression?}], isCoop, playMode(score|winner|coop), coopResult?, teamScore?, memoryPhoto?, playedAt, loggedBy, userId, isSharedCopy?`.
- `gameNights` (`GameNight`): `title,date,time?,location?,hostId,hostName,participants[],proposedGames[],rsvps{uid/name:yes|no},votes{uid/name:string[]},createdAt`.
- `userPreferences/{uid}`: `{ theme: "light"|"dark" }` (read/written by page).

## Components (high level)
- `components/AuthGroupProvider.tsx`: auth/group context provider.
- `components/Sidebar.tsx`, `MobileBottomNav.tsx`: navigation (views, groups, tools).
- `components/GameCard.tsx`, `components/VirtualizedGameList.tsx`/`VirtualizedLists.tsx`, `components/Skeletons.tsx`: library display.
- `components/SearchModal.tsx`: BGG search/add flow.
- `components/modals/*`: `GameDetailsModal`, `ScoresModal` (log/history), `AssignModal`, `BulkAssignModal`, `InviteModal`, `AddFromLibraryModal`, `GamePickerModal`, `RandomGameModal`, `ExploreGameModal`, `ProfileQrModal`, `ScanQrModal`.
- `components/views/*`: `RecommendationsTab` (exports `ExploreTab`), `AnalyticsTab`, `FriendsTab`, `GameNightsTab`.
- `components/BggRatingHex.tsx`, `BoardGame3DModel.tsx`, `NotificationBell.tsx`, `ErrorBoundary.tsx`/`ErrorBoundaries.tsx`.

## lib/
- `lib/types/index.ts`: shared domain types (`Game`, `Group`, `UserProfile`, `GamePlay`, `GameNight`, etc.).
- `lib/utils.ts`: `calculateScoreString` (safe-ish math eval for score expressions), `togglePlayerRow`, `createMarkup` (HTML for descriptions).
- `lib/searchServices.ts`: client helper calling `/api/search` then `/api/bgg` to return enriched results.
- `lib/bggExplore.ts`: BGG explore normalization (`normalizeHotness`, `normalizeTrend`, `getWeekStart`, `ExploreGame`).
- `lib/profileQr.ts`: encode/parse profile QR payload (`bgt-profile` JSON; falls back to email/uid heuristics).
- `lib/useModalClose.ts`: modal close helper hook.
- `lib/repositories/*`: Firestore repository layer (`baseRepository`, `gamesRepository`, `gameNightsRepository`, `gamePlaysRepository`, `groupsRepository`, `usersRepository`, barrel `index.ts`). Page currently also does some Firestore queries directly.
- `lib/validation/schemas.ts` (+ test): zod/validation schemas (see file when changing data shapes).
- `lib/hooks/useUserGames.ts`, `usePlayCounts.ts`: hooks (page currently implements similar logic inline; check before assuming hook is the source of truth).

## API Routes (server)
- `GET /api/search?q=`: BGG XML API2 search (`boardgame,boardgameexpansion`), returns `[{id,name,year}]`. Cached (`unstable_cache`, revalidate 1h).
- `GET /api/bgg?ids=`: BGG XML API2 thing+stats+versions, parses/norms game details (players/time/weight/categories/mechanics/bestPlayers/communityAge/dimensions/isExpansion/baseGameId/rating/rank etc.). Cached 24h.
- `GET /api/bgg-images?id=`: fetches BGG image gallery JSON, returns large image URLs. Cached 24h.
- `GET /api/bgg-hot`: BGG hotness XML passthrough. Cached 6h.
- `GET /api/explore?category=&offset=`: aggregates BGG hotness + trends (ownership/plays) via Geekdo JSON APIs, normalized to paged `ExplorePage`s (`hotness|bestsellers|mostPlayed`, page size 12). Cached 6h.
- `GET /api/media?url=`: image proxy/stream with long cache headers.
- `POST /api/rule-bot`: Gemini-backed "Rule Guru" Q&A for a game; accepts `{gameName,question,description,mechanics,minPlayers,maxPlayers,playTime,history}`; tries model chain with retry on 503.

All BGG-token routes require `BGG_API_TOKEN` server env; rule bot requires `GEMINI_API_KEY`.

## Notable Conventions / Gotchas
- `app/page.tsx` is a large client component holding most library UI + modal wiring; prefer extracting carefully and preserving prop shapes.
- Personal library query uses Firestore `in` on `[uid, partnerId?]` (Firestore `in` limit applies; currently only 1-2 ids).
- View/sort/filter state is persisted in `localStorage` keys prefixed `boardgame-tracker-*`.
- Some UI/state resets are done during render (compare key to previous state) to avoid setState-in-effect patterns.
- `next.config.ts`, `eslint.config.mjs`, `tsconfig.json` are minimal/default-ish; check before changing build behavior.
- `public/games.json` exists (static data asset) alongside live BGG fetch flows.
- Tests live next to code as `*.test.ts(x)` (lib) and use `jest.setup.tsx`.

## Commands
- `npm run dev` / `npm run build` / `npm run start`
- `npm run lint`
- `npm test` / `npm run test:coverage`
