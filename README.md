# PageQuest

> **Duolingo for books. Read. Listen. Battle. Climb.**

PageQuest is a Hindi-first reading habit project for Indian students. It turns short reading sessions into language-aware listening, comprehension challenges, vocabulary practice, and progress that is calculated by the server.

Built for the **Sarvam AI Year-End Hackathon**, Track 01: **Read More Books** (December 25–30, 2026).

> **Project status:** the v2 backend, game rules, and automated unit tests are implemented. The user-facing route pages and responsive product shell are not implemented yet. This repository is an active build, not a finished public app; no live demo is linked yet.

## Contents

- [Why PageQuest](#why-pagequest)
- [What is implemented](#what-is-implemented)
- [How it works](#how-it-works)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Environment variables](#environment-variables)
- [Database setup](#database-setup)
- [Useful commands](#useful-commands)
- [Project structure](#project-structure)
- [Integrity and content rules](#integrity-and-content-rules)
- [Development status](#development-status)
- [Contributing](#contributing)
- [License](#license)

## Why PageQuest

Most reading trackers reward time spent alone. PageQuest is designed around understanding what you read and making reading a repeatable, social habit:

- Read curated public-domain passages or add text you own.
- Listen to paragraph-by-paragraph narration across 11 Indian languages and English.
- Check comprehension with generated quizzes, spoken answers, or written answers.
- Learn words in context, practise reading aloud, and build a real reading streak.
- Compare real progress in a weekly league or invite a friend to an async duel.

The product is Hindi-first and supports **Hindi, English, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, and Telugu**.

## What is implemented

The current codebase contains the server-side foundation and APIs for:

| Area | Current capability |
| --- | --- |
| Identity and profile | Supabase anonymous sign-in, sign-out, profile setup, and current-user endpoint |
| Reading and progress | Reading sessions, passage completion, server-side XP events, streak rules, and reward limits |
| Boss Battle | Generated and cached quizzes, server-scored attempts, voice-answer judging, written-answer judging, and Dictate transcription |
| Listen and speech | Sarvam text-to-speech, pronunciation, read-aloud transcription, and scoring |
| Library | Curated passages, owned custom passages, semantic search, and document parse/import APIs |
| Vocabulary | Contextual word explanations and saved vocabulary collection |
| Social play | Weekly league data and async challenge creation, joining, and result endpoints |
| Daily play | Server-generated quests and claim endpoints |
| Sharing | Open Graph image routes for profile and challenge cards |

The interface routes listed in the plan (`/home`, `/library`, `/read/[passageId]`, `/league`, and `/challenge/[code]`) are **not built yet**. PWA installation and a deployed demo are also pending. The API is not a standalone end-user experience.

## How it works

1. A user signs in anonymously through Supabase and can create a profile.
2. Reading sessions and completions are sent to the server. The server validates them and records progress and XP.
3. Quiz answers are submitted to the server. The client does not receive the answer key or decide the score.
4. Sarvam outputs are generated on the server and cached where supported. A missing model response is reported as an error; the app does not substitute invented output.
5. League and challenge results come from real Supabase records. There are no seeded readers or demo leaderboard entries.

### Sarvam integrations

The server integrations cover Sarvam Bulbul text-to-speech, Mayura translation, 105B quiz and text generation, Saaras speech-to-text, Prism answer evaluation, Dictate, EmbeddingGemma 2 semantic search, and Document AI Parse. Live checks are available through `npm run verify:sarvam` and require a valid key and available API credits.

## Technology

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4
- Supabase Postgres, anonymous auth, Row Level Security, and Storage
- Sarvam AI APIs called from server-only modules
- Zod validation, Vitest, ESLint, and TypeScript

## Run locally

### Requirements

- Node.js compatible with the installed Next.js 16 release
- npm
- A Supabase project with anonymous sign-ins enabled
- A Sarvam API key for model-backed features

### Install and start

```bash
git clone https://github.com/Abhinay2007/PageQuest.git
cd PageQuest
npm install
cp .env.example .env.local
```

Fill in `.env.local` as described below, apply the database migrations, then start the development server:

```bash
npm run dev
```

The development server runs at <http://localhost:3000>. Since the frontend pages have not been built, this currently exposes backend routes rather than the planned reading app UI.

## Environment variables

Use `.env.example` as the template. Keep `.env.local` private and out of version control.

| Variable | Where it is used | Required |
| --- | --- | --- |
| `SARVAM_API_KEY` | Sarvam server requests | For model-backed features |
| `SARVAM_TTS_SPEAKER` | Hindi narration speaker override | No; defaults to `aparna_hi_customer` |
| `SARVAM_LLM_MODEL` | Text and quiz generation model | No; defaults to `sarvam-105b-conversations` |
| `SARVAM_STT_MODEL` | Speech-to-text model | No; defaults to `saaras:v4` |
| `SARVAM_PRISM_MODEL` | Answer evaluation model | No; defaults to `sarvam-prism` |
| `SARVAM_DICTATE_MODEL` | Dictation model | No; defaults to `dictate-v1` |
| `SARVAM_EMBEDDING_MODEL` | Semantic search embedding model | No; defaults to `embeddinggemma-2` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase browser-safe anon key | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-side database operations | Yes for admin-backed routes |

`SARVAM_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are server-only. Never rename them with a `NEXT_PUBLIC_` prefix, expose them in client code, or commit their values.

Without a configured Sarvam key, uncached AI features return an honest error. Supabase-backed routes also require valid project credentials and applied migrations.

## Database setup

The SQL migrations are in [`supabase/migrations`](supabase/migrations/). Apply them **in filename order** to your Supabase project using the Supabase SQL Editor or your normal migration workflow:

1. `20261225000001_init.sql`
2. `20261225000002_multilingual_languages.sql`
3. `20261225000003_more_models.sql`
4. `20261226000001_backend_fixes.sql`

Then enable **anonymous sign-ins** in the Supabase project's Authentication settings and set all three Supabase variables in `.env.local`. Migrations create the schema, access policies, RPCs, and storage configuration used by the backend. The migrations have not been applied to a shared project as part of this repository setup, so configure your own project before trying database-backed routes.

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local Next.js development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |
| `npm test` | Run the Vitest suite once |
| `npm run verify:sarvam` | Make live checks against configured Sarvam models; uses API credits |

## Project structure

```text
src/
├── app/
│   ├── api/                 # Next.js route handlers
│   └── og/                  # Open Graph image routes
├── content/                 # Passage catalogue and language definitions
├── features/                # Server logic grouped by product feature
├── lib/
│   ├── game/                # XP, streak, and game rules
│   ├── sarvam/              # Server-side Sarvam API clients and models
│   └── supabase/            # Supabase clients and auth helpers
└── types/                   # Shared database and application types
supabase/
└── migrations/              # Database schema, RLS, and backend changes
scripts/
└── verify-sarvam.ts         # Live Sarvam integration checks
docs/
└── PLAN.md                  # Approved v2 product and implementation plan
```

Route handlers live under `src/app/api/`; feature logic belongs under `src/features/`. Sarvam calls stay on the server. See [`docs/PLAN.md`](docs/PLAN.md) for the detailed product plan, game rules, model behavior, and verification notes.

## Integrity and content rules

- No fake users, seeded leaderboard, simulated progress, mocked model output, or hand-written quiz fallback.
- Supabase and the server are authoritative for user progress, scores, XP, streaks, quests, leagues, and challenges. Browser storage is only a UI cache.
- Only public-domain texts, original retellings, and pages supplied by the user belong in the library. Do not scrape modern books or translations.
- Keep all secrets out of client bundles and source control.
- If a model or database operation fails and no real cached result is available, surface the failure honestly.

## Development status

Implemented game and API logic has unit coverage. The current automated checks are recorded in [`docs/PLAN.md`](docs/PLAN.md); database-backed route checks still depend on a configured Supabase project. Remaining planned work includes the responsive app pages and navigation, PWA basics, real-device voice compatibility checks, production evaluation thresholds, deployment, and demo assets.

For coding-agent instructions, see [`AGENTS.md`](AGENTS.md). The approved v2 plan is the source of truth for scope and decisions.

## Contributing

Issues and focused pull requests are welcome. Before proposing a feature, check the [approved plan](docs/PLAN.md) and keep the project's no-fake-data, server-authoritative, secret-handling, and copyright rules intact. Do not commit secrets or generated user data.

## License

No repository license file is currently present. Until one is added, all rights are reserved; please do not assume the code is available for reuse under an open-source license.
