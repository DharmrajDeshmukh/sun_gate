# Install `sun_gate` on Your Laptop (5-Minute Guide)

This beginner-friendly guide helps you set up **`sun_gate`** on **Windows**, **macOS**, or **Linux** to take shared Sunday GATE mock exams with your group.

---

## Prerequisites (Install Once)

1. **Node.js LTS** (v18+ required; v22.5+ recommended)  
   Download from: [https://nodejs.org/](https://nodejs.org/)
2. **Git**  
   Download from: [https://git-scm.com/downloads](https://git-scm.com/downloads)

*(Verify both are installed by opening a terminal/PowerShell and running `node -v` and `git --version`.)*

---

## Step 1: Clone the Repository

Open Terminal (macOS/Linux) or PowerShell / Command Prompt (Windows) and run:

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd sun_gate
```

*(Replace `<YOUR_GITHUB_REPO_URL>` with the link your group admin sent you.)*

---

## Step 2: Run the One-Time Setup Script

- **Windows:** Double-click **`setup.bat`** (or run `setup.bat` in Command Prompt).
- **macOS / Linux:**
  ```bash
  chmod +x setup.sh && ./setup.sh
  ```

This checks Node.js, creates your `.env` file from `.env.example`, and runs `npm install` once.

---

## Step 3: Paste the Shared `.env` Keys

Open the newly created **`.env`** file in the `sun_gate/` folder using Notepad / VS Code / TextEdit, and paste the **3 lines** sent privately by your group admin:

```env
VITE_APP_MODE=shared
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_PUBLIC_KEY
```

Save the file. *(Never share or commit `.env` to GitHub — it is ignored automatically.)*

---

## Step 4: Launch `sun_gate`

In the `sun_gate/` folder terminal, run:

```bash
npm run dev
```

Open the app in your browser:
- **Vite dev URL (Shared Mode):** `http://localhost:5173`
- *(The local Express API runs alongside on `http://localhost:3000`. If you ever use offline **Local SQLite Mode** with `run_sun_gate.bat`, open `http://localhost:3000`.)*

Check the top navbar badge — it should say **`Shared Mode (Live Sync)`**.

---

## Step 5: Create Your Account & Start

1. Click **Create Account** on the login screen.
2. Enter your **Display Name**, **Email**, and **Password** (min 6 characters).
3. You're in!
   - All Sunday papers published by anyone in your group appear automatically in **Schedule & Library**.
   - Click **`Users: N`** in the header to see who has joined.
   - Your personal **Analytics**, attempts, and wrong answers are **100% private** — only the summary **Leaderboard** (rank, score, accuracy, time) is shared.

---

## How to Update Later

Whenever your group admin pushes a new feature to GitHub:

```bash
cd sun_gate
git pull
npm install
npm run dev
```

Your `.env` file and Supabase account/history stay untouched!

---

## Common Troubleshooting

| Problem | Fix |
| :--- | :--- |
| **`Supabase Configuration Needed` yellow banner** | Check `.env` has no typos, no extra quotes, and `VITE_APP_MODE=shared`. Restart `npm run dev` after editing `.env`. |
| **Signup says "Confirm email"** | Ask your group admin to disable **Confirm email** in Supabase → Authentication → Providers → Email (or check your spam folder and click the verification link). |
| **Port `3000` or `5173` already in use** | Close any old terminal/server window (on Windows, double-click `stop.bat`). |
| **`node:sqlite` error in Local Mode** | Upgrade Node.js to **v22.5+ LTS** from [nodejs.org](https://nodejs.org/). *(In Shared Supabase Mode, Node v18+ works too.)* |
| **Windows Defender / Firewall prompt** | Click **Allow access** for Node.js on private networks so localhost works smoothly. |
| **Changes don't show up live** | Supabase Realtime pushes new papers instantly, and the app also auto-polls every 15 seconds. Refresh once if your network briefly dropped. |
