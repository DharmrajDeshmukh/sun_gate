# sun_gate Offline-First PWA Verification Checklist

Run this quick checklist using **Chrome DevTools** (`F12` → **Network** tab → **No throttling / Offline** dropdown) on a production build (`npm run build` or your live Vercel URL).

> **Note:** Service Workers cache the full production bundle in `vite build` (not `vite dev`). Always test offline launch on your **Vercel HTTPS URL** or `npm run build` + `npx vite preview`.

---

## 1. Offline App Launch from Desktop / Phone Icon + KaTeX Math
- [ ] Visit `sun_gate` **once online** and let papers load in **Schedule & Library**.
- [ ] Install the app as a PWA (Chrome address bar → **Install sun_gate**, or Safari Share → **Add to Home Screen**).
- [ ] Verify in **DevTools → Application → Service Workers** that the SW is **Activated and running**.
- [ ] Verify in **DevTools → Application → Cache Storage** that `js`, `css`, `html`, `pwa-icon.svg`, and **KaTeX `.woff2`/`.ttf` font files** are cached.
- [ ] Turn Wi-Fi **OFF** (or set **Network → Offline**).
- [ ] Close and reopen `sun_gate` from your **Desktop / Home Screen icon**.
- [ ] Confirm the app opens cleanly (no blank screen, no dinosaur page), routes like `/library`, `/analytics`, and `/import` work directly on refresh, and **all KaTeX math formulas render with zero missing symbols**.

## 2. Seeing All Cached Papers Offline
- [ ] While still **Offline**, open **Schedule & Library (`/library`)**.
- [ ] Confirm all previously fetched papers, syllabi, MCQ/MSQ/NAT counts, and scheduled dates appear immediately.
- [ ] Confirm navbar shows the subtle **`Offline`** pill (clicking it triggers `runSync` safely without crashing).
- [ ] Open a paper's **Leaderboard** while offline and confirm it shows **`Cached · last updated HH:MM`**.
- [ ] *(First-time offline visit check)* In a fresh Incognito window with **Offline** enabled before ever visiting online, confirm a clean empty state (*"Connect once to download papers for offline use"*) displays rather than a white screen.

## 3. Starting & Completing an Exam Offline (Instant Score + Analytics)
- [ ] While **Offline**, click **Start Exam** on a cached paper (enter Name + Reg No if not yet set).
- [ ] Verify the exam header shows the subtle **`Offline · Saved locally`** indicator — **and confirm going offline does NOT trigger any anti-cheat warning**.
- [ ] Answer MCQ, MSQ, and NAT questions, open the **GATE Scientific Calculator**, mark a question for review, and click **`Submit Exam`**.
- [ ] Confirm the **Review & Solutions** screen opens **immediately** with exact score, accuracy, negative marks, KaTeX solutions, and the badge **`Saved Offline — will sync automatically when online`**.
- [ ] Open **Analytics (`/analytics`)** while still offline — confirm the new attempt immediately updates KPI cards, growth chart, topic mastery, and history table.

## 4. Killing / Refreshing Tab Mid-Exam Offline & Resuming Intact
- [ ] Start another exam while **Offline**.
- [ ] Answer 2 questions, mark 1 for review, and let the timer tick down for ~15 seconds.
- [ ] **Close the browser tab completely** (simulating battery dead / laptop shutdown / crash).
- [ ] Reopen `sun_gate` (still **Offline**).
- [ ] Confirm the **`Resume Interrupted Exam`** banner appears at the top.
- [ ] Click **`Resume`** and verify **exact saved answers, 5-state palette colors, shuffle seed, timer/stopwatch, per-question timings, and warning counts** are restored intact.

## 5. Reconnecting Online → Single-Flight Auto-Sync (Zero Duplicates)
- [ ] Turn Wi-Fi back **ON** (or switch **Network → No throttling**).
- [ ] Confirm the navbar pill transitions briefly to **`Syncing...`** and then clears back to normal online state (`pendingCount = 0`).
- [ ] Refresh the page and open **Supabase → Table Editor → `attempts`**.
- [ ] Verify the offline attempt appears **EXACTLY ONCE** (deduplicated by `client_id` UUID via `onConflict: 'client_id'`).
- [ ] Open **Analytics** and **Leaderboard** — confirm your offline attempt is now ranked with everyone else and the `"Saved Offline"` badge is gone.

## 6. Switching `reg_no` With a Pending Queued Attempt
- [ ] Go **Offline**.
- [ ] Set student identity to **Alice (`2024BIT001`)**.
- [ ] Start and submit an exam offline → verify `sync_queue` contains 1 `ATTEMPT` with `studentRegNo: "2024BIT001"`.
- [ ] Click **`Switch`** in the navbar and switch identity to **Bob (`2024BIT002`)** *before* reconnecting.
- [ ] Go back **Online** and wait for auto-sync to complete.
- [ ] Verify in **Supabase → `attempts`** that the synced row belongs to **`2024BIT001` (Alice)** — NOT Bob!
- [ ] Verify **Alice's `/analytics`** shows that attempt, while **Bob's `/analytics`** does NOT.
