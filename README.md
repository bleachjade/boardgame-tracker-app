# Boardgame Tracker

[![Tests](https://github.com/bleachjade/boardgame-tracker-app/actions/workflows/test.yml/badge.svg)](https://github.com/bleachjade/boardgame-tracker-app/actions/workflows/test.yml)
[![codecov](https://codecov.io/gh/bleachjade/boardgame-tracker-app/branch/main/graph/badge.svg)](https://codecov.io/gh/bleachjade/boardgame-tracker-app)
![Jest](https://img.shields.io/badge/Jest-29-C21325?logo=jest&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16.2-000000?logo=nextdotjs&logoColor=white)

A personal board game shelf, score logger, and game-night planner built with Next.js and Firebase. It supports English and Thai, imports game data from BoardGameGeek, and keeps friends, groups, lists, and play history in one place.

## Features

- **Library** — add games from BoardGameGeek, filter and sort your shelf, pin favourites, manage personal lists, and import/export data.
- **Explore** — browse BGG hotness, top sellers, and most-played games with lazy-loaded artwork and one-tap add to library.
- **Score logging** — competitive, single-winner, and co-op matches with expression-based score math, saved player rows, and memory photos.
- **Analytics** — play sessions, winners, spending, ROI, shelf-capacity estimation, and charts for recent activity.
- **Social** — friend profiles, QR codes, shared/coupled libraries, friend groups, and game-night events with RSVPs and voting.
- **Game details** — BGG metadata, Thai translations, rules/video links, and Gemini-powered rule questions.

## Stack

- Next.js 16 (App Router, Route Handlers), React 19, TypeScript 5
- Tailwind CSS 4, lucide-react, react-i18next
- Firebase Authentication and Firestore
- BoardGameGeek XML/JSON APIs, Google Generative AI, Puppeteer
- Jest 29 with ts-jest and Testing Library; coverage uploaded to Codecov by GitHub Actions

## Getting Started

Prerequisites: Node.js 20+ and npm.

```bash
git clone https://github.com/bleachjade/boardgame-tracker-app.git
cd boardgame-tracker-app
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). There is no `.env.example` in this repository yet, so create `.env.local` with the variables below.

## Environment Variables

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase client config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firestore project |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Firebase app ID |
| `BGG_API_TOKEN` | Optional BoardGameGeek API token for higher search limits |
| `GEMINI_API_KEY` | Gemini rule bot |

Keep `.env.local` out of version control.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Jest suite |
| `npm run test:watch` | Run Jest in watch mode |
| `npm run test:coverage` | Generate coverage in `coverage/` |

## Testing and CI

Jest covers scoring utilities, BGG data normalization, QR parsing, schemas, repositories, and search helpers. `.github/workflows/test.yml` runs the coverage job on pushes to `main` and on pull requests, then uploads `coverage/lcov.info` to Codecov. Add a `CODECOV_TOKEN` repository secret if the repository is private; public repositories can upload without one.

The Codecov and Tests badges above read from that workflow. The Jest badge shows the pinned major version.

## Deployment

Deploy to Vercel with the same environment variables set in the project settings. The app uses Firebase for persistence and Next.js Route Handlers for BGG, media, and AI proxies, so no separate backend is required.

## Learn More

- [Next.js Documentation](https://nextjs.org/docs)
- [Firebase Documentation](https://firebase.google.com/docs)
- [BoardGameGeek API](https://boardgamegeek.com/wiki/page/BGG_XML_API2)
