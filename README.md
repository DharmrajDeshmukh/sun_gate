# sun_gate — GATE CBT Mock Exam Platform (Local + Shared Multi-User)

A production-quality GATE (TCS iON) Computer-Based Test simulator with a smart schema parser, SHA-256 + Jaccard/Cosine duplicate detector, seeded Fisher-Yates shuffler, draggable scientific calculator, strict anti-cheat proctoring, paper generator prompt modal, optional scheduling & untimed practice, and Recharts analytics dashboard.

Supports two modes automatically:
- **Local Mode (default, zero cloud setup):** Uses Node's built-in `node:sqlite` (`data/sun_gate.db`) with instant local auto-login.
- **Shared Cloud Mode (~10 friends via Supabase Free Tier):** Shared paper library with Realtime sync, private per-user attempts & analytics via Row Level Security (RLS), and safe Sunday leaderboards!

---

## Quick Start (Local SQLite Mode)

**Windows:** Double-click **`start.bat`** (or **`update.bat`** after pulling updates).  
**macOS / Linux:** `chmod +x setup.sh && ./setup.sh`  
**CLI:** `npm run setup && npm start` → open `http://localhost:3000`.

---

## Shared Multi-User Setup (Supabase Free Tier)

### For Repo Owner (1-time 5-min Supabase setup)
1. Create a free project at [https://supabase.com](https://supabase.com).
2. In your Supabase dashboard, open **SQL Editor → New Query**, paste the entire contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - Creates `profiles`, `papers`, `questions`, `attempts` with strict RLS policies (`attempts` are strictly private per `user_id`; `papers`/`questions` are shared across all logged-in users).
   - Creates the safe `paper_leaderboard(p_paper_id)` and `get_server_time()` RPCs and enables Realtime on `papers`.
3. In **Authentication → Providers → Email**, make sure Email auth is enabled (tip: disable "Confirm email" during testing so friends can log in immediately).
4. Copy your **Project URL** and **Anon Public Key** from **Project Settings → API**.
5. Copy `.env.example` to `.env` and fill it in:
   ```env
   VITE_APP_MODE=shared
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_ANON_PUBLIC_KEY
   ```
   *(Never commit `.env` to GitHub — it is already in `.gitignore`.)*
6. Share those 3 `.env` lines privately with your friends!

### For Friends (`git clone` → paste `.env` → `npm install` → `npm run dev`)
```bash
git clone <YOUR_GITHUB_REPO_URL>
cd sun_gate
cp .env.example .env    # then paste the 3 Supabase lines from the repo owner
npm install
npm run dev
```
Open `http://localhost:5173`, click **Create Account** with your Email, Password & Display Name, and start! When anyone publishes a Sunday paper, it appears instantaneously in everyone's **Schedule & Library**. Your personal analytics stay strictly private; only the safe summary **Leaderboard** (rank, score, accuracy, time) is shared.

---

## What's Included (Upgrades 1–4)
1. **Anti-Cheat / Tab-Switch Penalty System (`strict_mode`):**
   - Fullscreen entry prompt on start, debounced `visibilitychange` + `window.blur` + `fullscreenchange` monitoring (1.5s debounce).
   - Warning 1 of 2 → Final Warning (2 of 2) → 3rd violation immediately locks & auto-submits with `submission_reason = "AUTO_SUBMIT_VIOLATIONS"`, persisting `violation_count` and timestamped `violation_logs`.
2. **Built-in Paper Generator Prompt (`/import` → `Get Paper Prompt`):**
   - Quick-fill inputs (`EXAM_ID`, `SUNDAY_DATE`, `TARGET_EXAM`, `SYLLABUS`, `TOTAL_QUESTIONS`, `TOTAL_MARKS`, `DURATION_MINUTES`) live-substitute into the verbatim GATE setter prompt with one-click copy.
3. **Optional Scheduling & Optional Timer:**
   - `is_scheduled`: Date + exact local start time stored as UTC ISO `scheduled_start_at`, locked Waiting Lobby synced to server clock, auto-unlocks live when time hits `00:00`.
   - `is_timed`: Toggle countdown timer vs gentle elapsed stopwatch (never auto-submits on time when untimed).
   - `strict_mode`: Default ON for scheduled exams, optional for practice/untimed.
4. **Spoiler-Free Import:**
   - Shows structural verification only (`ID`, `Section`, `Type`, `Marks / Neg`, `Difficulty`, `Parsed & Key Matched`) — zero question/answer leak before the exam.

## Routes
| Route | Description |
| :--- | :--- |
| `/` & `/analytics` | Private Personal Growth Dashboard (KPIs, 6 Recharts charts, history table with violation badges) |
| `/library` | Schedule & Paper Library (live waiting lobby, Edit settings, Leaderboard modal, Realtime sync) |
| `/import` | Smart Paper Import, `Get Paper Prompt` modal, scheduling/timer/strict toggles & duplicate detector |
| `/exam/:id` | TCS iON GATE CBT Exam Console (or Waiting Lobby if scheduled & not unlocked yet) |
| `/review/:attemptId` | Post-Exam Review, Violation Log, Solutions & **Leaderboard** tab |

## Scripts
- `npm run dev` — Start Express API (`localhost:3000`) + Vite dev server (`localhost:5173`)
- `npm run typecheck` — Run TypeScript type check (`tsc --noEmit`)
- `npm run build` — Build production bundle to `dist/`
- `npm run db:init` — Initialize local SQLite DB (`data/sun_gate.db`)
- `npm start` — Start local production server at `http://localhost:3000`
