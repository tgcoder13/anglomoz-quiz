# AngloMoz Quiz Competition
**Angola Hall × Mozambique Hall of Residence**

A quiz competition website with two portals:

| Portal | URL | Who uses it |
|---|---|---|
| Home / Hall standings | `/` | Everyone |
| **Occupant Portal** | `/#/occupant` (or `/occupant`) | Hall occupants sign up, take quizzes, see results and leaderboards |
| **Admin Portal** | `/#/admin` (or `/admin`) | Organisers upload and schedule quizzes, view results, manage occupants, nominate finalists, confirm the Final result |
| Judges | `/judge` | The 4 Final judges **run the Final**: start, timer, reveal, next round, point adjustments, approvals |
| Final big screen | `/final` | Projector view of the live Final (no login) |

The site is a single page. Moving between Home, Occupant and Admin never reloads the page,
so it works inside embedded previews and on slow hostel networks.

## What's new in version 2.9: judges show questions (no timer, no scoring)
- **Show a question**: on `/judge` (and Final → Live for super admins) a paginated picker lists every available question:
  the Final pool, the question bank and past quiz questions (duplicates removed), with search, source and subject filters and "Hide questions already shown".
  **Show** puts the question on every screen at once (`POST /api/judge/final/display {action:'show'|'reveal'|'hideAnswer'|'clear'|'resetShown', key}`,
  `GET /api/judge/final/questions`; admin versions are super only). No timer, no scoring, no finalist phones. The answer stays hidden until a judge presses **Reveal the answer**.
- To give a hall admin super admin rights: Twingod → Settings → Admins → change the scope to **All halls** (no update needed).

## What's new in version 2.8: speed round one at a time, individual team round, secret scores
- **Speed round, one player at a time.** Order: Angola 1, Mozambique 1, Angola 2, Mozambique 2, ... Each player gets the full time
  (default 1:30). The next player starts automatically after a 6-second "Get ready", and only after the current one finishes (time up or
  all questions done). Waiting players see their place in the queue; they cannot answer. Spare pool questions are added to the speed
  round so players get different questions (they overlap only if the pool runs short). A server heartbeat (every 0.4 s) hands over turns on time.
  With 10 finalists the speed round takes about 16 minutes.
- **Team round, individual turns.** The halls alternate, and each hall's turns rotate through its members. That finalist picks and answers alone,
  and the points go to their own score (counted for the knockout). Turns per hall are raised automatically to the size of the bigger hall.
- **Scores secret until the reveal.** During the live Final, students, finalists, the home page and the big screen get no points at all
  (no hall totals, player points, adjustment points or speed results). Judges and admins still see everything. Everything shows once the places are revealed.
- **"Are you sure?" in the Normal and Team rounds too** (tap, then "Yes, lock it in"). The speed round stays one tap per answer.

## What's new in version 2.7: the judges run the Final, live sync, more pressure
- **Judges run the day.** Any judge can press every Final button on `/judge` (start the Final, next turn, pick for a finalist, start timer,
  reveal, end round, next round). `POST /api/judge/final/control`. Hall admins only nominate, press Ready, watch and confirm;
  their control requests get 403. The super admin keeps the same buttons as a backup (`/api/admin/final/control`), but nothing needs him.
  Every control carries the run `seq`, so two judges pressing at once cannot skip a step (the second gets "already moved on").
- **Timing.** Default 45 s per question (old 30 s settings move to 45 once). Normal and Team rounds: the question stays hidden until
  a judge starts the timer, then everyone gets **5 s to read** (answers refused, buttons disabled) before the countdown. Speed round: no pause.
- **Final stage drama.** Tap an answer, then **"Yes, lock it in"**. The last 10 s pulse red with a heartbeat sound, the last 5 shake,
  and a 2 s "LOCKED IN" pause comes between questions (enforced on the server).
- **Exco confirm.** After the reveal both hall admins press **Confirm the result** (Final → Live). When both have confirmed, every screen
  shows *OFFICIAL RESULT*. The super admin can confirm for a hall as a backup. Starting or resetting the Final clears it.
- **Live sync.** `GET /api/final/stream` (Server-Sent Events) pushes a signal whenever the Final changes, and every open screen
  (phones, judges, admins, big screen, home page, occupant dashboard card) refetches within about 0.1 s. Screens also refresh when the tab comes back or the
  network returns, and a slow poll stays on as a safety net. Nobody needs to press refresh.
- Admin tab renamed **Final → Live**. Old backups, screenshots and the `tools/` folder were removed.

## What's new in version 2.5: Final test mode and judge passwords
- **Test mode** (any admin, Final → Live → *Set up a test run*): rehearse the whole Final on the live site with 1-4 temporary test finalists per hall
  (ANG/TEST/n, MOZ/TEST/n, password `test1234`; optional computer players) and 4 test judges (testjudge1-4, password `judge1234`). In test mode the Final starts once 1 test judge has logged in and 1 approval is enough.
- The "What's new" tutorial is shown to admins only.
  **End test** deletes every test account, answer and score and restores the real Final and judges exactly (they are saved in the `finalTest` meta field while the test runs).
- **Judge passwords**: stored encrypted (AES-256-GCM, key derived from the site secret) next to the login hash; only the super admin can see them (*Show* button in Final → Judges).
  Hall admins, judges and occupants never receive them. Judges created before 2.5: set a new password once to make it visible.

## What's new in version 2.4: new Final rounds and the dramatic reveal
- **Normal round**: a **number board (1 to 30)**. Finalists take turns, alternating **Angola, Mozambique, Angola...**. The finalist whose turn it is taps a number on their phone and answers that question **alone**. Every pick shows straight away on the big screen, the admins' and the judges' screens. The quizmaster can also pick a number (or a random one) for a finalist with a phone problem.
- **Team round**: the same board, but the **halls** take turns. Every member of the picking hall locks in their own answer; the hall scores the **average**.
- **Speed round**: the questions **keep coming** on each phone (no choosing). Finalists can **skip**. Default: **20 questions in 1 minute 30 seconds**.
- **Knockout**: no questions. The scores so far are added up and the **top 2 of each hall** go through. Everyone sees the **names only**; the scores stay hidden (except for admins and judges) until the end.
- **Final stage**: the 4 qualifiers each answer **10 questions** on their phones. When all have finished, **any 3 of the 4 judges press End quiz**, then the judges reveal the places **one at a time from 5th to 1st** with a drumroll, a countdown, a full-screen reveal on every screen and confetti for the champion.
- **Places**: 1st to 4th by the final stage score (ties go to the higher earlier total); **5th = the best knocked-out finalist**. The **hall of the 1st-place finalist wins**.
- Normal, Team and Speed are optional (at least one). Board size, turns, seconds and points can be changed in *Final -> Rounds*.
- An older (v2.3) Final is reset to "Getting ready" automatically on update; the title, finalists and question pool are kept.

## What's new in version 2.3: the live, multi-round Grand Final
- **No emoji** anywhere on the site. Medals are shown as 1st to 5th, and badges use short text labels.
- **3 to 5 rounds**, chosen in *Final → Rounds*: Normal, Team (each finalist answers alone; the hall gets the team average), Individual speed (faster correct answers earn a bonus), Knockout (the lowest scorers are knocked out until 4 remain, then the 4 do a speed run and the best of them is the Final champion), and a Tie-breaker that is only played if the halls are level.
- **Quizmaster sync**: an admin runs *Final → Live*: **Start the Final**, then **Show question**, **Start timer**, **Reveal answer**, **End round**, **Next round**. Finalists' phones, judges, admins, the home page and the projector page (`/final`, no login) all follow at the same moment. Finalists tap one answer before the timer ends.
- **Question pool of 100 to 150** with pages, search and filters, and **Remove questions** buttons (all, generated, own, or seen). The Final uses **60% own questions** (written, uploaded or pasted by the admins) and **40% generated** ones. A question that any finalist already answered in an earlier quiz is **never used**.
- **4 judges** (added by Twingod in *Final → Judges*, log in at `/judge` or with *Judge login* on the Admin page). Judges see every answer live, can **add or remove points with a written reason** (shown to everyone), and must approve each round. The next round only starts, and the winner is only announced, after **at least 3 of the 4 judges approve**.
- Server: `final.js` (engine and routes), judges in `db.judges`. An older v2.2 Final is converted automatically; finalists and the pool are kept.

## What's new in version 2.2: the Grand Final
- **Final** (admin) and a **Final card** at the top of the occupant's *My Quizzes*, plus a live **Final page** and a Final box on the public home page.
- Each hall admin nominates **4 or 5** finalists from their highest scorers; occupants see if they qualified.
- One shared Final question pool: 80 built-in Nigeria-focused suggestions — well-known facts and 2024–2026 current affairs (`final-questions.js`, Art/Education/Science/Mathematics), the question bank, or new questions.
- Both halls click “ready”, then an admin starts it: the same questions for every finalist (shuffled), one shared countdown, strict anti-cheat.
- Live scoreboard (progress live, scores on submit); hall score = average of its finalists; champion hall crowned; corrections after the end.
- Every password box has a Show/Hide button (added automatically by `public/js/common.js`).
- Data lives in `db.final` (saved to MongoDB as a meta field).

## What's new in version 2.1: your own certificate design
- **Upload your own certificate design** (Admin → Certificates → Certificate design) and place the details on it by dragging boxes:
  name, hall, matric no, position, score, points, quiz list, date, year, certificate ID, QR code, approval stamps, approver names and your own text.
  Each box has font, colour, alignment, bold, italic and CAPITALS options; the text shrinks to fit its box. Landscape and portrait designs both print on A4.
- Designs: winners, participation (both halls), and an optional per-hall participation design. Hall admins edit the shared designs and their own hall's; Twingod edits all.
- **Certificates can be printed or downloaded only after approval**, by occupants and admins alike.
- Fix: certificate approvals are now stored in MongoDB.

## What's new in version 2.0: competition certificates
- **Overall Top 5 winners**: everyone's points from every *closed* quiz that has **"Counts towards the Overall Top 5"** ticked are added up (ties: less total time wins). The overall 1st–5th get a winner's **Certificate of Recognition**. Released only when **both** the Angola admin and the Mozambique admin approve. If another counted quiz closes or scores change, both approvals reset automatically.
- **Participation, one per occupant**: everyone who has submitted at least one quiz gets a Certificate of Participation **issued by their own hall**, listing the quizzes they took. **Only their own hall admin approves it** (one by one, selected, or "Approve all pending").
- **Printing**: occupants print or download their own approved certificates (Profile → My certificates). Admins print the winners, or all/selected participation certificates, at once, **one per A4 landscape page** (or Save as PDF), in groups of 50 for big lists.
- **Official stamps & QR code**: every certificate shows the approving admin's hall stamp (both halls on winners' certificates) and a **QR code** that opens the website's verify check.
- **Overall leaderboard** on My Home, an **Official Overall Champions** podium on the home page once both halls approve, a confetti celebration when a certificate is released, and a new "What's new" tour (v2.0).
- Twingod (super admin) can see everything, withhold a winner's certificate and remove approvals, but cannot approve.

## What's new in version 1.5

**For occupants**
- **Profile page** (Profile in the top bar): stats (quizzes, points, average, accuracy, best finish, wins), editable room/department/phone/email, and change password.
- **11 badges**: First Steps, Sharp Mind (80%+), Perfect Score, Speedster, On Fire (3 in a row), Podium Finish, Champion, Regular (5 quizzes), Veteran (10), Fair Play, Hall Hero. New badges pop up on the result page.
- **Certificates** with both hall logos: **Certificate of Recognition** for 1st to 5th place and **Certificate of Participation** for everyone else.
- **Approval by both halls:** after a quiz closes, the certificates stay hidden until the **Angola admin AND the Mozambique admin** both approve the list on the admin **Certificates** page. Admins can untick (withhold) anyone. If scores or positions change after approval (answer key edited, attempt reset, certificate withheld), the approval is cancelled automatically and both must approve again. The super admin can see the status, withhold, and remove approvals, but cannot approve. Admin previews carry a "PREVIEW – NOT YET APPROVED" watermark. Only approved certificates pass *Verify a certificate*.
- **"What's new" tutorial:** a popup walks through each new feature one slide at a time (Next/Back, dots, swipe on phones, Skip). It shows once per account (remembered on the server, so it works on any device). Replay it from *Profile → What's new* (occupants) or *What's new* in the sidebar (admins). Download as an image or print / save as PDF. Each has an ID that anyone can check from the home page (footer → *Verify a certificate*). Admins can open any occupant's certificate from the Results page ().

**For quiz creators**
- **Questions per occupant**: upload a pool (e.g. 60) and choose how many each person gets (All / 10 / 20 / 30 / any number).
- **Minimal repetition**: each person's questions are chosen to (1) avoid what their roommates already got (room numbers like "A12", "a 12" and "A-12" count as the same room), (2) spread unavoidable overlap evenly, (3) avoid questions they saw in earlier quizzes, (4) use every question about equally. Tip: a pool 3× the per-person number gives the best variety.
- **Hard shuffle** (on by default) for everyone, not just roommates. It uses a cryptographically secure shuffle (Fisher–Yates with crypto.randomInt) and weighs how close two people are: roommates ×10, started within 20 minutes ×5, same department ×3, anyone else ×1.
  - *Order:* a question two close people share is put at a different number for each.
  - *Options:* the correct answer is moved to the letter that close people had least for that question, and correct letters are balanced inside each quiz (no "all C").
  - *Safe:* "All/None of the above" stays last; questions whose options mention letters ("Both A and B") are never shuffled.
  - Test (40 people, 20 of 50 questions): same question at the same number, 305 pairs with plain random vs **1** with hard shuffle; roommates had the same answer letter on a shared question **0** times (36 with plain random).
- The Results page shows a **Question variety** card (how often each question was given and how many questions roommates shared).

**Question bank & tags** (in the admin sidebar)
- Keep reusable questions with tags such as Sports, History, Round 1. Import CSV (optional `tags` column) or pasted text (optional `Tags: Sports` line), or add one by one.
- Filter by tag, search, bulk-tag, delete, and create a quiz from selected questions.
- **Build a random quiz**: pick tags + how many; least-used questions are picked first.
- In the quiz editor: *Add from question bank* and *Save these questions to bank*.
- Hall admins see their own hall's bank plus questions the super admin shares with both halls.

### Solid colours (v1.5.2)
All see-through colours were replaced with solid, non-transparent ones: hall labels, status badges, tags, chips, highlighted rows/cards, the top bar and the popup background. The changes are one block at the end of `public/css/style.css` (marked **SOLID COLOURS**). Delete that block to go back to the old look.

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

Already online and want to update? See **UPDATE-GUIDE.md**.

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
- In the quiz editor, **Add from … suggestions** adds them straight into the quiz you're writing. Copied questions are tagged "from Mozambique" / "from Angola" and can be edited freely.

### English check when uploading
- **Check English** in the quiz editor checks spelling, grammar and punctuation in the title, questions, options and explanations (British English, via the free LanguageTool service, with a basic built-in checker if it can't be reached).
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
