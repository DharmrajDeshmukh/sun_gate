# sun_gate Multi-User Verification Checklist

Test everything in **under 5 minutes** using **2 browser windows** (one **Normal** window + one **Incognito / Private** window) while running in **Shared Mode (Live Sync)**.

## Prerequisites
- `.env` is filled with valid `VITE_APP_MODE=shared`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
- `supabase/schema.sql` has been run in your Supabase SQL Editor.
- App is running (`npm run dev` → open `http://localhost:5173`).
- Top navbar badge displays **`Shared Mode (Live Sync)`**.

---

## 1. Register 2 Separate Accounts & Check `Users: 2`
- [ ] **Window 1 (Normal):** Click **Create Account**, register **User A** (e.g., `usera@test.com`, Display Name: `Alice`).
- [ ] **Window 2 (Incognito):** Open the same URL, click **Create Account**, register **User B** (e.g., `userb@test.com`, Display Name: `Bob`).
- [ ] Confirm both windows show the green **`Shared Mode (Live Sync)`** badge in the top navbar.
- [ ] Click the **`Users: 2`** pill in the navbar (wait up to 30s or reload once) and confirm BOTH `Alice` and `Bob` appear in the Members popover.
- *(Note: If signup asks to verify email, disable "Confirm email" in Supabase → Authentication → Providers → Email for instant logins.)*

## 2. Live Paper Import Sync (User A → User B)
- [ ] As **User A**, go to **Import Paper**.
- [ ] Click **`Get Paper Prompt`**, fill quick-fill fields, click **`Copy Prompt`**, and confirm `"Copied!"` appears.
- [ ] Click **`Load Template`** (or paste a valid `<<<SUN_GATE_PAPER>>>` paper) and click **`Parse, Validate & Detect Duplicates`**.
- [ ] Confirm the **`Parsed Paper Structure`** table is **spoiler-free** (NO question text, options, answers, or solutions visible).
- [ ] Click **`Publish to Shared Library`**.
- [ ] Switch to **Window 2 (User B)** on **Schedule & Library** — confirm the new paper appears automatically via Realtime (or 15s polling fallback) **without manual refresh**.
- [ ] Confirm **User B** does NOT see Edit/Delete buttons for User A's paper (only creator can edit/delete).

## 3. Scheduled Locked Lobby + Untimed Practice Mode
- [ ] As **User A**, import or edit a paper with:
  - `Schedule exact date & start time` = **2 minutes from now**.
  - `Enable countdown timer` = ON.
  - `Enable anti-cheat` = ON.
- [ ] As **User B**, open that paper in **Schedule & Library** and click **Lobby** (`/exam/:examId`).
- [ ] Confirm BOTH User A and User B see the locked Waiting Lobby with countdown `Starts in 00d : 00h : 00m : XXs` and disabled **`Unlocks at HH:MM AM/PM`** button.
- [ ] Wait until countdown hits `00` — confirm BOTH windows unlock **automatically at the exact same second** and turn green (**`Start Exam Now`**).
- [ ] Also test an **Untimed Practice** paper (`is_timed = false`, `strict_mode = false`):
  - Confirm header shows **`Elapsed: HH:MM:SS`** (green stopwatch), NO countdown warnings, and NO `Warnings: 0/2` pill.

## 4. Concurrent Attempt & 3-Violation Auto-Submit
- [ ] Start the **SAME strict scheduled paper** simultaneously as **User A** and **User B** (both with shuffling enabled).
- [ ] Verify User A and User B get **independent question sequences** (different shuffle seeds) and **independent warning counters**.
- [ ] In **User A's window**:
  - Switch tab / Alt+Tab once → verify **`Warning 1 of 2`** modal appears and top bar shows `Warnings: 1/2` (amber).
  - Switch tab / Alt+Tab a second time → verify **`FINAL WARNING (2 of 2)`** modal appears and top bar shows `Warnings: 2/2` (red pulsing).
  - Switch tab / Alt+Tab a third time → verify exam **locks & AUTO-SUBMITS immediately**, redirecting to `/review/:attemptId` with red badge **`Auto-submitted (3/3 tab violations)`** and 3 timestamped entries in the **Proctoring Violation Log**.
- [ ] Verify **User B's window** is **completely unaffected** (`Warnings: 0/2`) and User B can finish and submit normally!

## 5. Private Personal Analytics & Shared Leaderboard
- [ ] Go to **Analytics (`/analytics`)** as **User A** → confirm ONLY User A's attempts appear (including the `Auto (3/3)` badge on the history row).
- [ ] Go to **Analytics (`/analytics`)** as **User B** → confirm ONLY User B's attempts appear (User A's history, scores, wrong questions, and topic mastery are completely invisible to User B).
- [ ] Open the **Leaderboard** tab on the Review page (or click the Trophy icon on `/library`) as BOTH users → confirm BOTH `Alice` and `Bob` appear ranked accurately by score, accuracy, and time taken, with **no raw answers or private analytics exposed**.
