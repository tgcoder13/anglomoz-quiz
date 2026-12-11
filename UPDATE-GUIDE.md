# Updating your live site to version 2.4 (about 10 minutes)

Your site is already running on Render, with your data in MongoDB Atlas. To update it you only
replace the **code files on GitHub**. Render sees the change and rebuilds the site by itself.
**Your occupants, quizzes, scores and admin accounts are safe**, because they live in MongoDB, not in the files.

---

## Step 0: Pick a quiet time (important)
- Don't update while a quiz is **open** and people are taking it. The site restarts for about 1–2 minutes.
  (If it does happen, nothing is lost: answers are saved as people go and the timer is kept on the server.
  But people would see a "loading" screen for a moment.)
- Late night or early morning is best.

## Step 1: Download a backup (1 minute)
1. Log in to your **live** site as **Twingod**.
2. Go to **Settings → Backup & restore → Download backup**.
3. Keep the file safe. If anything goes wrong you can restore it with the same card.

## Step 2: Unzip the new version
1. Download **`anglomoz-quiz.zip`** (version 2.4) and unzip it.
2. You get an **`anglomoz`** folder.

## Step 3: Upload the new files to GitHub (3 minutes)
1. Open your repository on **github.com** (the one Render uses).
2. Click **Add file → Upload files**.
3. Open the unzipped **`anglomoz`** folder, select **everything inside it** (Ctrl + A), and drag it into the upload box.
   - GitHub replaces the old files with the same name and adds the new ones
     (v2.4 adds no new files; it changes `final.js` and several files in `public`. Upload everything.)
     (v2.3 adds three new files: **`final.js`** (next to `server.js`), **`public/js/final-stage.js`** and **`public/js/judge.js`**. **Make sure all three are uploaded**, or the site won't start.)
     (v2.2 adds one new file: **`final-questions.js`** (next to `server.js`), the 80 suggested Final questions (Nigeria-focused: well-known facts and current affairs). **Make sure it is uploaded**, or the site won't start.
     If you are coming from 1.5.x: v2.0 added one new file, **`public/js/qrcode.js`**, the QR code maker. Make sure it is uploaded.)
   - Do **not** upload a `node_modules` or `data` folder if you have one. They are not needed.
4. In the box at the bottom type something like `Version 2.4` and click **Commit changes**.

## Step 4: Watch Render update (2–5 minutes)
1. Open **dashboard.render.com** → your web service.
2. Under **Events** you will see a new deploy starting ("Deploy started for … Version 1.5").
3. Wait until it says **Deploy live** .
   - If nothing starts after 2 minutes, click **Manual Deploy → Deploy latest commit**.

## Step 5: Check it worked (2 minutes)
1. Open your site and press **Ctrl + F5** (or pull down to refresh on a phone) to load the new version.
2. **Admin:** log in. You should see **Question Bank** in the sidebar, and in *Upload Quiz* a
   **Questions per occupant** box.
   The **"What's new" tutorial** should pop up the first time each admin logs in.
3. **Occupant:** log in. The tutorial pops up once, and you should see **Profile** in the top bar.
4. All your old occupants and quizzes should still be there. Old quizzes keep working as before.
   Everyone gets all the questions until you set a number in *Questions per occupant*.

Your cron-job.org pinger does not need any change: `/healthz` is the same.

---

## If something goes wrong
| Problem | Fix |
|---|---|
| Render says **Deploy failed** | Open the deploy log. Usually a file is missing: upload the whole folder again. Your old version keeps running until a new deploy succeeds. |
| The site looks old / buttons missing | Press **Ctrl + F5**. Phones: close the tab and open it again. |
| Data looks wrong | Settings → Backup & restore → upload the backup from Step 1. |
| Need to go back to the old version | GitHub → **Commits** → open the commit before "Version 1.5" → **Browse files**… or easier: in Render, **Events** → click an older deploy → **Rollback**. |

---

## What changes in version 2.4: the new Final rounds
**Before the day**
1. **Final -> Rounds** now shows: Normal round (board size, turns each, seconds, points), Team round (board size, turns per hall, seconds, points), Speed round (questions, total seconds, points), Knockout (top 2 per hall, always on) and Final stage (questions, seconds each, always on). The defaults match what you asked for: board of 30, speed 20 questions in 90 seconds, final stage 10 questions.
2. The Normal round needs (number of finalists x turns) numbers on the board; the checklist tells you if the board is too small.
3. Finalists, judges and the question pool work as before. After updating, the Final goes back to **Getting ready** (finalists and questions are kept), so both halls click **We're ready** again.

**On the day**
1. **Normal and Team rounds**: press **Next turn**. The finalist (or the hall) whose turn it is taps a number on their phone. If a phone fails, type the number or press **Random number**. Then **Start timer** and **Reveal answer**.
2. **Speed round**: press **Start**. Questions stream on every finalist's phone; they can skip. It ends by itself after the time, then press **Reveal results**.
3. **Knockout**: press **Reveal who goes through**. Everyone sees the names of the top 2 per hall; only admins and judges see the points.
4. **Final stage**: press **Start**. The 4 qualifiers answer 10 questions each. When they have all finished, **3 of the 4 judges press End quiz**.
5. **The reveal**: on the judges' page, press **Reveal 5th place**, then 4th, 3rd, 2nd and finally the champion. Each press plays a drumroll and a countdown on every screen (projector, phones, admins). Turn the projector's sound on. Twingod can press reveal himself only if no judge can.
6. Each round still needs **3 of 4 judge approvals** before the next one starts.

## What changes in version 2.3: the live Grand Final
**Before the day**
1. **Twingod** opens **Final → Judges** and adds the **4 judges** (name, username, password). Give each judge their login.
2. **Final → Rounds**: tick **3 to 5** rounds and set the number of questions, seconds and points for each:
   Normal round, Team round (the hall gets the team average), Individual speed round (fast correct answers earn a bonus),
   Knockout (the lowest are knocked out until 4 remain; those 4 do a speed run) and Tie-breaker (only if the halls are level).
3. **Final → Finalists**: each hall admin ticks 4 or 5 finalists, as before.
4. **Final → Questions**: build a pool of **100 to 150**. Use **Write a question**, **Upload or paste** or **From question bank** for your **own** questions (60% of the Final),
   and add some **generated suggestions** (40%). The list has pages, search and filters. **Remove questions** empties the pool (or only the generated, own or seen ones).
   Questions a finalist already answered in an earlier quiz are marked **Seen** and are never used.
5. Both hall admins click **We're ready**. The checklist on **Final → Quizmaster** shows anything still missing.

**On the day**
1. Put **`yoursite/final`** on a projector (no login; **Full screen** button).
2. Finalists log in on their phones and open **My Quizzes → Final**. Judges log in at **`yoursite/judge`**.
3. The quizmaster presses **Start the Final**, then for each question **Show question → Start timer → Reveal answer**. Every screen follows at the same moment.
   Answers lock automatically when everyone has answered or the timer ends. A finalist who leaves the page while a question is open loses that question.
4. After each round, **3 of the 4 judges** must approve before **Next round** works. Judges can add or remove points (always with a reason) for a finalist or a whole hall.
5. When the last round ends, the winner is announced once **3 of the 4 judges** approve the final results.

**Also:** all emoji have been removed from the site. Badges now show short labels (for example 80%, FAST, TOP3).
Your old v2.2 Final settings are converted automatically (finalists and questions are kept).

## What changes in version 2.2: the Grand Final
- **Final** in the admin sidebar, and a **Final card at the top of My Quizzes** for every occupant.
- **Finalists:** each hall admin opens **Final → Finalists**, ticks **4 or 5** of their highest scorers (top scorers are listed first) and saves.
  Occupants immediately see **“You qualified ”** or **“Not selected”** on the Final card.
- **Questions:** both admins add questions to **one shared Final pool** in **Final → Questions**:
  80 ready-made **Nigeria-focused suggested questions**: well-known Nigerian facts and current affairs up to December 2026 in Art, Education, Science and Mathematics (for example the 2026 JAMB cut-off marks, the Dangote Refinery listing, NELFUND, Fela's Grammy and the 2026 tax rules), questions from the **question bank**, or **write your own**.
  After logging in, hall admins get a reminder asking them to choose as many questions as possible (until the Final starts).
- **Start:** set the number of questions and the time in **Overview & start**. When **both halls click “We're ready”**, any admin can start it.
  Every finalist gets the **same questions** (each in their own shuffled order, with shuffled options) and **one shared countdown**.
  All the usual anti-cheat rules apply (leaving the page submits the Final immediately).
- **Live scoreboard:** on the occupant Final page, the admin Final page and the **public home page**. It shows each finalist's progress live,
  and each score appears as soon as that finalist submits (so nobody can work out answers by watching scores change).
  **Hall score = average points of its finalists** (fair even if one hall has 4 finalists and the other 5). The winning hall is crowned at the end.
- **After the Final:** finalists see their score, rank and corrections. Twingod can **reset** the Final after a rehearsal (keeps finalists and questions).
- **Show password:** every password box (occupant log in and sign-up, admin login, change password) now has a **Show / Hide** button, so people can check what they typed. It hides again automatically when the form is sent.
- The Final has its own results, so it does **not** change the normal rankings, badges or certificates.

## What changes in version 2.1
- **Your own certificate design.** Admins → Certificates → **Certificate design**. Upload your design (PNG or JPG),
  drag the details (name, position, score, date, QR code, approval stamps…) into the empty spaces, and save.
  The app then fills in every occupant's details on your design. There are 4 design slots: winners, participation (both halls),
  and an optional special participation design for each hall. Without an uploaded design the built-in AngloMoz certificate is used.
- **Print only after approval.** Nobody (occupants **or admins**) can print or download a certificate until the required
  approval is given. Pending previews show a **PREVIEW** mark and have no print or download button.
- **Fix:** certificate approvals are now saved to MongoDB too. In 2.0 they could be lost when Render restarted, so
  **please check the approvals again after updating** (approve again if any are missing).
- Pressing **Esc** now closes popups. New "What's new" tour (2.1).
- No new files this time; just upload the whole folder as usual.

## What changes in version 2.0
- **Certificates are now for the whole competition**, not for each quiz:
  - **Winners (overall 1st–5th)**: all counted quizzes combined, approved by **both** hall admins.
  - **Participation**: one per occupant who took at least one quiz, from their own hall, approved by **their own hall admin**.
- In each quiz's settings there is a new tick box: **Counts towards the Overall Top 5** (on for both-hall quizzes, off for hall-only ones).
- Approved certificates can be **printed one per A4 page**, one at a time or all together, and each one has a **QR code** for checking it.
- Any approvals made in version 1.5.1 for single quizzes are no longer used. Approve again on the new **Certificates** page.
