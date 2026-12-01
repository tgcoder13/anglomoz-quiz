# AngloMoz Quiz Competition
**Angola Hall × Mozambique Hall of Residence**

A quiz competition website with two portals:

| Portal | URL | Who uses it |
|---|---|---|
| Home / Hall standings | `/` | Everyone |
| **Occupant Portal** | `/#/occupant` (or `/occupant`) | Hall occupants sign up, take quizzes, see results and leaderboards |
| **Admin Portal** | `/#/admin` (or `/admin`) | Organisers upload and schedule quizzes, view results, manage occupants |

The site is a single page. Moving between Home, Occupant and Admin never reloads the page,
so it works inside embedded previews and on slow hostel networks.

## Run it

Requires **Node.js 18+**.

```bash
npm install
npm start            # → http://localhost:3000
```

The first run creates `data/db.json` with **three admin accounts**:

| Username | Role |
|---|---|
| `ANG/26/27/002` | Angola Hall Secretary |
| `MOZ/20/27/002` | Mozambique Hall Secretary |
| `Twingod` | Admin |

Passwords are stored only as secure hashes (never in plain text). Usernames are not case-sensitive.
Each admin can change their own password in **Admin → Settings**, and add/remove other admins there.


## Putting it online
See **[DEPLOY-GUIDE.md](DEPLOY-GUIDE.md)** for step-by-step instructions using free hosting: Render (website), MongoDB Atlas (database) and cron-job.org (keeps it awake).

- Set the environment variable `MONGODB_URI` and the site stores everything in MongoDB. Without it, it uses `data/db.json` (fine on your own computer, but wiped on hosts like Render).
- `GET /healthz` returns `ok`. Point your uptime pinger at it.
- Super admin **Settings → Backup & restore** downloads all data as one file, or restores it.

## Features

### Hall sections (who sees what)
- Every quiz has an **audience**: *Both halls*, *Angola only* or *Mozambique only*.
  Occupants **never see** quizzes for the other hall: not on their dashboard, the home page, or leaderboards. The server blocks access too.
- Admins have **hall access**:
  | Admin | Access |
  |---|---|
  | `ANG/26/27/002` | Angola Hall only: Angola quizzes, results, occupants |
  | `MOZ/20/27/002` | Mozambique Hall only |
  | `Twingod` | Super admin: everything, and can manage admin accounts |
  Hall admins can only create quizzes for their own hall. The super admin can change anyone's access in **Settings**.

### Occupant Portal
- Sign up with name, matric number, hall, room, department, phone, email, then log in with matric number + password
- **Home screen**: my rank in my hall, my points, Angola vs Mozambique standings, and a **leaderboard** (my hall's overall ranking + each quiz)
- **One attempt per quiz**: a quiz can never be retaken (an admin can reset an attempt if needed)
- **Score & corrections** after submitting: score, %, rank, time, and each question with the correct answer, the student's answer and an optional explanation
- **Strict mode** (on by default):
  - Copying, cutting, pasting, highlighting, right-click, printing and common shortcuts are disabled
  - Switching tab/app, minimising, refreshing, closing the page or clicking away for more than about a second **submits the quiz immediately**
  - The admin's results show "Left page (auto)" for these
- Answers autosave. The quiz auto-submits when time runs out.

### Admin Portal
- Dashboard: hall standings, submissions, live attempts, recent activity (scoped to the admin's hall)
- **Upload a quiz**: question builder, CSV upload, or paste text from Word/WhatsApp
- Per quiz: audience, time limit, open/close times, **strict mode**, shuffle, leaderboard, and **when to release corrections**:
  - *After the quiz closes* (recommended: stops early finishers leaking answers)
  - *Right after each person submits*
  - *Never* (score only)
- **Close now** button: ends a live quiz, submits anyone still in it, and releases "after close" corrections
- Results per quiz with ranking, hall comparison, how each attempt was submitted, export to CSV, reset an attempt
- Occupants (scoped to hall): search, export CSV, reset password, delete
- Settings: change password. Super admin can add admins and set their hall access.


### Sharing questions between halls (Suggestions)
- When a hall admin uploads an **Angola-only** or **Mozambique-only** quiz, its questions (with answers) are shared with the other hall's admin as **suggestions**. Untick "Share these questions…" in the editor to keep a quiz private. Joint ("both halls") quizzes are not shared.
- **Suggestions** page (sidebar, with a count of new ones): tick questions, then either start a new quiz with them or add them to one of your existing quizzes. You can also **Dismiss** ones you don't want, and they stay dismissed.
- In the quiz editor, **💡 Add from … suggestions** adds them straight into the quiz you're writing. Copied questions are tagged "from Mozambique" / "from Angola" and can be edited freely.

### English check when uploading
- **✍️ Check English** in the quiz editor checks spelling, grammar and punctuation in the title, questions, options and explanations (British English, via the free LanguageTool service, with a basic built-in checker if it can't be reached).
- It runs automatically when you **Save / Publish** and after a CSV or paste import. Click a suggestion to fix it, **Ignore** it, or add a word (such as a name) to the shared **dictionary**.
- **Fix all safe ones** never changes names (capitalised words) or answer options. Check those yourself.

### Deleting occupants
- Deleting an occupant logs them out within about 30 seconds and **blocks their matric number** from logging in or signing up again (slashes, spaces and capital letters don't matter).
- **Occupants → Removed accounts** lists blocked matric numbers, with "Allow sign-up again".
- Sign-up rejects a phone number or email already used by another account, and the Occupants list flags **possible duplicates** (same name, phone or email).

### CSV format
```
question,option_a,option_b,option_c,option_d,answer,points,explanation
What is the capital of Angola?,Luanda,Maputo,Huambo,Benguela,A,1,Luanda is the capital of Angola.
```
`answer` = letter (A–F) or the exact option text. `points` and `explanation` are optional.

### Paste-text format
```
1. What is the capital of Angola?
A. Luanda
B. Maputo
C. Huambo
Answer: A

2. Which hall's motto is "Cradles of Great Ife Queens"?
A) Angola
B) Mozambique *
Explanation: It is Mozambique Hall's motto.
```

## Deploying online
This is a standard Node app. It works on Render, Railway, Fly.io, a VPS, etc.
- Start command: `npm start` (honours the `PORT` env variable)
- All data lives in `data/db.json`. Make sure that folder is on a **persistent disk** and back it up. You can point to another folder with `DATA_DIR=/path`.
- Serve it over HTTPS.

## Project structure
```
server.js            Express API + JSON storage
data/db.json         Database (created automatically)
public/
  index.html         Single page shell
  css/style.css
  js/common.js       Shared helpers (API calls, storage, modals)
  js/home.js         Landing page + hall standings
  js/occupant.js     Occupant portal
  js/admin.js        Admin portal
  js/main.js         Router (switches between home / occupant / admin)
  img/               Hall logos
```

## Limits of anti-cheating
A website can block copying and detect when someone leaves the page, but it **cannot** stop someone using a second phone,
taking a photo of the screen, or sitting with a friend. For important rounds, consider supervising in a common room.
