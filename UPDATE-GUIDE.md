# Updating your live site to version 2.1 (about 10 minutes)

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
1. Download **`anglomoz-quiz.zip`** (version 2.1) and unzip it.
2. You get an **`anglomoz`** folder.

## Step 3: Upload the new files to GitHub (3 minutes)
1. Open your repository on **github.com** (the one Render uses).
2. Click **Add file → Upload files**.
3. Open the unzipped **`anglomoz`** folder, select **everything inside it** (Ctrl + A), and drag it into the upload box.
   - GitHub replaces the old files with the same name and adds the new ones
     (if you are coming from 1.5.x: v2.0 added one new file, **`public/js/qrcode.js`**, the QR code maker. Make sure it is uploaded.)
   - Do **not** upload a `node_modules` or `data` folder if you have one. They are not needed.
4. In the box at the bottom type something like `Version 2.1` and click **Commit changes**.

## Step 4: Watch Render update (2–5 minutes)
1. Open **dashboard.render.com** → your web service.
2. Under **Events** you will see a new deploy starting ("Deploy started for … Version 1.5").
3. Wait until it says **Deploy live** ✅.
   - If nothing starts after 2 minutes, click **Manual Deploy → Deploy latest commit**.

## Step 5: Check it worked (2 minutes)
1. Open your site and press **Ctrl + F5** (or pull down to refresh on a phone) to load the new version.
2. **Admin:** log in. You should see **🏦 Question Bank** in the sidebar, and in *Upload Quiz* a
   **🎲 Questions per occupant** box.
   The **"What's new" tutorial** should pop up the first time each admin logs in.
3. **Occupant:** log in. The tutorial pops up once, and you should see **👤 Profile** in the top bar.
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

## What changes in version 2.1
- **🎨 Your own certificate design.** Admins → 🎓 Certificates → **🎨 Certificate design**. Upload your design (PNG or JPG),
  drag the details (name, position, score, date, QR code, approval stamps…) into the empty spaces, and save.
  The app then fills in every occupant's details on your design. There are 4 design slots: winners, participation (both halls),
  and an optional special participation design for each hall. Without an uploaded design the built-in AngloMoz certificate is used.
- **🔒 Print only after approval.** Nobody (occupants **or admins**) can print or download a certificate until the required
  approval is given. Pending previews show a **PREVIEW** mark and have no print or download button.
- **Fix:** certificate approvals are now saved to MongoDB too. In 2.0 they could be lost when Render restarted, so
  **please check the approvals again after updating** (approve again if any are missing).
- Pressing **Esc** now closes popups. New "What's new" tour (2.1).
- No new files this time; just upload the whole folder as usual.

## What changes in version 2.0
- **Certificates are now for the whole competition**, not for each quiz:
  - **Winners (overall 1st–5th)**: all counted quizzes combined, approved by **both** hall admins.
  - **Participation**: one per occupant who took at least one quiz, from their own hall, approved by **their own hall admin**.
- In each quiz's settings there is a new tick box: **🏆 Counts towards the Overall Top 5** (on for both-hall quizzes, off for hall-only ones).
- Approved certificates can be **printed one per A4 page**, one at a time or all together, and each one has a **QR code** for checking it.
- Any approvals made in version 1.5.1 for single quizzes are no longer used. Approve again on the new **🎓 Certificates** page.
