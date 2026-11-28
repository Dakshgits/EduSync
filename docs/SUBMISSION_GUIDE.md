# Round 2 submission guide

**Deadline: Saturday 28 November 2026, 11:30 PM.** Submission form: https://forms.gle/tx7xZnZ3e7j1pdeG8
Required PDF name: **`DakshKumarSaxena-Round2.pdf`** (FullName-Round2). It must contain:

1. GitHub repository link
2. Working demo video link
3. Deployed platform link (optional)

Submit what you have if time is short: the evaluators say they judge the work you completed.

## 0. Secrets hygiene (do this first, 10 minutes)
An environment **example** file must contain only placeholders. If real values were ever committed to Git (even in an example file), assume anyone who can see the repository can read them, even after you delete them later, because Git keeps history.
1. **Rotate** every value that was committed: generate a new `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), choose a new database password, and change that password anywhere else you have reused it.
2. Put the new values **only** in your hosting dashboards (Render environment variables) and your local, git-ignored `.env`. Changing `JWT_SECRET` signs everyone out once: that is expected.
3. This version's `.env.example` contains placeholders only, and `.env` stays ignored by `.gitignore`.
4. Do not set `DATABASE_URL` in a committed file. It overrides every other database setting.
Rewriting Git history is optional once the secrets have been rotated, because the old values no longer work.

## 1. Get the code onto GitHub (10 minutes)
Follow `docs/GIT_COMMIT_PLAN.md`. It makes nine commits with clear messages and ends with `git push`. Check https://github.com/Dakshgits/EduSync/commits/main afterwards.

## 2. Redeploy (Render + Vercel)
1. In Render, open your PostgreSQL → **Backups** (or run `pg_dump`) **before** the first deploy of this version.
2. Pushing to GitHub triggers both deploys. Watch the Render logs for `Applying migration 002_target_selected.sql`, `Applying migration 003_courses_and_submission_types.sql`, then `EduSync API listening`.
3. Keep `SEED_ON_START=false` in Render. Do not run `npm run seed` against the live database.
4. Open https://edusync-pink.vercel.app/, sign in with **your professor account** and check *Courses*: your old groups and assignments are inside **General Course (GEN101)**.
5. To show the full demo (courses, individual and group work) without touching real data, use a **separate empty database**, or demo locally with Docker where `SEED_ON_START=true` loads the demo data.
Only put the Vercel link in the PDF once these steps work for you.

## 3. Record the demo video (5–7 minutes)
Windows: press **Win + G** (Xbox Game Bar) → Capture → Record, or use OBS Studio. Use a browser window of about 1366 px wide and turn off notifications.
Suggested script:

| Time | Show |
|---|---|
| 0:00 | One sentence: what EduSync does, tech stack (React, Express, PostgreSQL, Docker) |
| 0:30 | **Login / registration**: validation, show/hide password, password checklist; sign in as a student → student dashboard |
| 1:15 | Student dashboard: courses grid, progress, deadlines; click a **course** → its assignments |
| 2:00 | **Individual assignment** as `ananya.iyer`: Open OneDrive link → "Yes, I have submitted" → confirm; progress changes |
| 3:00 | **Group assignment** as `ishita.rao` (member): button disabled, leader named. Then as `vihaan.gupta` (leader): acknowledge → all members shown as counted |
| 4:00 | **Professor** (`admin@edusync.demo`): dashboard, course page (students, groups), assignment monitoring with the Pending/Submitted/Overdue filters, analytics |
| 5:00 | Create an assignment (type Individual vs Group, selected recipients) |
| 5:45 | **Behind the scenes**: `database/ER_DIAGRAM.md`, the `submission_progress` view, `submissionService.acknowledge` (leader check inside a transaction), the API tests passing |
| 6:30 | Mention what you would improve (see README → Known limitations) |

Upload to Google Drive or YouTube (**Unlisted**). Set sharing to **Anyone with the link can view** and open the link in a private window to confirm it plays.

## 4. Update the README
Replace the "Demo video" row near the top of `README.md` with your link. If you change the UI, recapture screenshots into `docs/screenshots/` (same file names) and commit them.

## 5. Make the PDF
Use any editor, or send me the three links and I will produce `DakshKumarSaxena-Round2.pdf` in the same layout as your Task 1 PDF. Check that each link is clickable and opens in a private window.

## Interview preparation: be ready to explain
- Why PostgreSQL tables instead of "collections"; the relationship between users, courses, enrolment, groups, assignments, submissions.
- Why a group has **one** submission record, and how that makes "leader acknowledges for everyone" true by construction.
- Where leader-only is enforced (server, inside a transaction with a row lock) and why hiding the button is not security.
- How progress is computed (the `submission_progress` view) and why group stats are not double counted.
- How the database was upgraded without losing Round 1 data (migration `003`, `tests/migration.test.js`).
