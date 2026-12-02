# Put AngloMoz Quiz online for free

**Render + MongoDB Atlas + cron-job.org** · about 30–40 minutes · no coding, no bank card

| Service | What it does | Cost |
|---|---|---|
| **GitHub** | Stores the website's files. Render reads them from here. | Free |
| **MongoDB Atlas** | The database: accounts, quizzes and scores. Data is kept permanently. | Free forever (512 MB) |
| **Render** | Runs the website and gives you a link like `https://anglomoz.onrender.com` | Free |
| **cron-job.org** | Visits the site every 10 minutes so it never falls asleep | Free |

> **Will free be enough for 500–1,000 clicks a day?** Yes.
> - **Bandwidth:** the site has been made light. A first visit downloads about 77 KB, and repeat visits use the browser's saved copy. 1,000 visits a day comes to roughly 2–3 GB a month, under Render's free 5 GB.
> - **Storage:** the database can hold tens of thousands of quiz attempts.
> - **Speed:** easily enough for this traffic.

Use a computer (laptop or desktop) with **Google Chrome** for the setup. A phone is fine for using the site afterwards.

---

## Before you start

1. **Unzip `anglomoz-quiz.zip`.** You'll get a folder called **`anglomoz`**. Inside are `server.js`, `package.json`, `storage.js`, a `public` folder and some other files.
2. Open a notepad. You'll copy two things into it along the way: a **database password** and a **connection string**.

---

## Part 1: GitHub (where the files live)

1. Go to **https://github.com** and click **Sign up**. Create a free account and verify your email.
2. Click the **+** at the top right, then **New repository**.
   - **Repository name:** `anglomoz-quiz`
   - Choose **Private**. This keeps your files hidden from the public.
   - Leave everything else as it is and click **Create repository**.
3. On the next page, click the link **"uploading an existing file"**.
4. Open your unzipped **`anglomoz`** folder on your computer. Select **everything inside it** (Ctrl + A), then drag it into the GitHub upload box.
   - ⚠️ Drag the **contents** of the folder, not the `anglomoz` folder itself. `package.json` must end up at the top level of the repository.
   - If `.gitignore` doesn't show up because it's a hidden file, that's okay.
5. Wait for the uploads to finish, then click the green **Commit changes** button.
6. Check that you can see `package.json`, `server.js`, `storage.js` and the `public` folder listed on the repository page. ✅

---

## Part 2: MongoDB Atlas (the database)

1. Go to **https://www.mongodb.com/cloud/atlas/register** and sign up. Signing in with Google is easiest.
2. When asked to deploy or create a cluster, choose the **Free** option (it may say **M0**).
   - **Provider:** AWS
   - **Region:** pick **Frankfurt (eu-central-1)** if it's offered, otherwise the closest European region. This keeps it close to Render's Frankfurt server.
   - **Name:** leave it as `Cluster0`
   - Click **Create Deployment**.
3. **Create a database user.** A security box will appear.
   - **Username:** for example `anglomoz`
   - **Password:** click **Autogenerate Secure Password**, then copy the password into your notepad 📝.
     *If you type your own password instead, use only letters and numbers. Symbols like `@ : / ? #` break the connection string.*
   - Click **Create Database User**.
4. **Allow Render to connect.**
   - In the left menu, open **Network Access** (under *Security*), then click **Add IP Address**.
   - Click **ALLOW ACCESS FROM ANYWHERE**. It fills in `0.0.0.0/0`.
   - Click **Confirm**.
   - This is needed because Render's free servers don't have a fixed address. Your database is still protected by the username and password.
5. **Get the connection string.**
   - Go to **Database / Clusters** and click **Connect** next to `Cluster0`.
   - Choose **Drivers**, then **Node.js**.
   - Copy the string. It looks like this:

     ```
     mongodb+srv://anglomoz:<db_password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
     ```
   - Paste it into your notepad. **Replace `<db_password>`, including the `< >`, with your password from step 3.**
     For example: `mongodb+srv://anglomoz:Xy7Pq2Lm9Rt4@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`
   - 📝 Keep this string safe. It's the key to your database.

You don't need to create any tables or collections. The website sets everything up by itself the first time it starts.

---

## Part 3: Render (runs the website)

1. Go to **https://render.com** and click **Get Started**. Choose **Sign up with GitHub**; this connects the two accounts.
2. In the Render dashboard, click **+ New**, then **Web Service**.
3. Under *Git Provider*, pick your **`anglomoz-quiz`** repository.
   - If it isn't listed, click **Configure account / Connect GitHub** and give Render access to that repository.
4. Fill in the form:

   | Field | What to enter |
   |---|---|
   | **Name** | `anglomoz`. This becomes your link, e.g. `https://anglomoz.onrender.com`. If the name is taken, Render adds letters. |
   | **Language** | `Node` |
   | **Branch** | `main` |
   | **Region** | **Frankfurt (EU Central)** (closest to Nigeria) |
   | **Root Directory** | leave **empty** |
   | **Build Command** | `npm install` |
   | **Start Command** | `npm start` |
   | **Instance Type** | **Free** |

5. Scroll to **Environment Variables** and click **Add Environment Variable**:

   | Key | Value |
   |---|---|
   | `MONGODB_URI` | your full connection string from Part 2 (with the real password in it) |

6. *(Optional)* Open **Advanced** and set **Health Check Path** to `/healthz`.
7. Click **Deploy Web Service**.
8. Watch the log. After 2–4 minutes you should see:

   ```
   Storage: MongoDB (anglomoz)
   Created new database with admin accounts: ANG/26/27/002 (Angola), MOZ/20/27/002 (Mozambique), Twingod (all)
   AngloMoz Quiz running on http://0.0.0.0:10000
   ```
   ...followed by **"Your service is live 🎉"**.
9. Click your link at the top of the page (e.g. `https://anglomoz.onrender.com`). The site is online! 🎉
   - **Admin portal:** log in with the same three admin accounts and passwords as before.
   - **Occupants** can sign up straight away.

**If the log says "Could not connect to the database":**
- Check that `<db_password>` was replaced with the real password, and that the `< >` are gone.
- Check that Network Access in Atlas has `0.0.0.0/0`.
- Fix the value under **Environment** in Render, then click **Manual Deploy → Deploy latest commit**.

---

## Part 4: cron-job.org (keeps the site awake)

Free Render sites fall asleep after 15 minutes without visitors, and the next visitor then waits about a minute. A pinger stops that from happening.

1. Go to **https://cron-job.org** and create a free account. Confirm your email.
2. Click **Cronjobs**, then **Create cronjob**.
   - **Title:** `AngloMoz keep awake`
   - **URL:** `https://YOUR-SITE.onrender.com/healthz`, using your real link with `/healthz` at the end
   - **Execution schedule:** **Every 10 minutes**
   - Click **Create**.
3. After about 10 minutes, open the job's **History**. It should show **200 OK** and the response `ok`. ✅

**Alternative: UptimeRobot.** At https://uptimerobot.com, click **Add New Monitor**, choose type **HTTP(s)**, paste the same `/healthz` URL and set the interval to **5 minutes**. It also emails you if the site goes down. You can use both services; that's fine.

> A site that's awake all month uses about 744 of Render's 750 free hours. That's enough for **one** free web service. Don't create a second free Render web service in the same account, or the hours run out before the month ends.

---

## Part 5: Bring over your existing data (optional)

The online site starts empty, apart from the three admin accounts. To copy data from the preview site:

1. On the **old (preview) site**, log in as **Twingod** and go to **Settings**, then **💾 Backup & restore**, then **Download backup**.
2. On the **new Render site**, log in as **Twingod** and go to **Settings**, then **Restore from backup…**. Choose the file and confirm.
3. You'll be logged out. Log in again and everything will be there.

---

## Looking after the site

> **Updating to a new version?** Follow **UPDATE-GUIDE.md**: you only re-upload the files to GitHub, and your data stays in MongoDB.


**Make a weekly backup.**
Go to **Settings → Download backup** as Twingod and keep the files in Google Drive. The free database doesn't make backups for you.

**Change something on the website later.**
1. Go to your GitHub repository, then **Add file**, then **Upload files**.
2. Drag in the changed files. They replace the old ones.
3. Click **Commit changes**.
4. Render redeploys automatically in about 2–3 minutes.

Your data is safe in MongoDB and isn't affected by updates.
⚠️ **Don't update while a quiz is live.** The site restarts for about a minute during an update.

**Watch your usage (once a month).**
- **Render:** go to **Billing / Usage** and check bandwidth (5 GB free each month) and instance hours (750).
- **MongoDB:** open your cluster's **Metrics** page and check storage (512 MB free).

If you never add a bank card, you can't be charged. The worst case is that Render pauses the site until the next month. At your expected traffic you should stay well inside the limits.

**Keep these private:**
- The `MONGODB_URI` string and the database password
- The admin passwords. Consider changing them in **Settings** after launch, because they've been shared in chat.

**Give people a nicer address (optional).**
A domain like `anglomoz.com.ng` costs money. Once you have one, add it under **Render → Settings → Custom Domains** (2 are included free).

---

## Quick troubleshooting

| Problem | Fix |
|---|---|
| The site takes about a minute to open | It was asleep. Check that the cron-job.org job is active and shows **200 OK**. |
| Render log: *Could not connect to the database* | Wrong password in `MONGODB_URI`, the `< >` weren't removed, or Atlas Network Access is missing `0.0.0.0/0`. |
| Render log: *Cannot find module* | `package.json` isn't at the top level of the GitHub repository. Upload the **contents** of the `anglomoz` folder, not the folder itself. |
| *Session expired* after restoring a backup | That's normal. Log in again. |
| The English check says "basic check" | The free LanguageTool service was busy. Try again in a minute. Saving still works. |
| Data disappeared after a redeploy | `MONGODB_URI` isn't set. The log would show `Storage: file …`. Add the variable and redeploy. |
