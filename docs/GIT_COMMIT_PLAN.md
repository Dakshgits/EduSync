# Git commit plan (Round 2)

Your repository already has real history (11 commits). This plan adds **nine new commits on top of it**, one per stage of the work. You make them yourself, so the history is genuine.
Every changed file is staged exactly once (checked by script before this guide was written: after the nine commits `git status` is clean).

> The application is tested at the **final** commit. Individual middle commits are logical stages and are not each guaranteed to build or run on their own, because files in one stage import files from another.

## 0. Put the updated project into your existing repository (PowerShell)

The ZIP does **not** contain `.git` or `.env`, so your history and secrets stay where they are. Copy them into the new folder:

```powershell
$old = "C:\path\to\your\current\EduSync"        # <-- change this: your existing project folder (has .git and .env)
Expand-Archive "$HOME\Downloads\EduSync-Round2-Complete.zip" -DestinationPath "$HOME\Downloads\EduSync-R2" -Force
$new = "$HOME\Downloads\EduSync-R2\EduSync"

Copy-Item "$old\.git" "$new\.git" -Recurse -Force      # your commit history
Copy-Item "$old\.env"  "$new\.env"                     # your local secrets (stay untracked)
cd $new
git status --short                                       # should list modified and new files, no errors
git log --oneline -3                                     # your last real commits
```
From now on `$new` is your project folder (you can move it where the old one was after you finish).
Check that `.env` is **not** listed by `git status` (it is ignored).

## 1. Make the nine commits

Run these one block at a time and read each output. `git add -- <paths>` stages only those paths.

### Commit 1: `feat: enhance authentication UI and validation`

```powershell
git add -- frontend/src/components/forms frontend/src/pages/auth/Login.jsx frontend/src/pages/auth/Register.jsx frontend/src/pages/shared/Profile.jsx frontend/src/utils/format.js frontend/src/index.css
git commit -m "feat: enhance authentication UI and validation" -m "Show/hide password, live password checklist, field validation, loading states, role-based redirect; shared base styles and format helpers."
```

### Commit 2: `feat: implement course management and enrollment`

```powershell
git add -- database/migrations backend/src/models/sql.js backend/src/models/userModel.js backend/src/models/courseModel.js backend/src/models/groupModel.js backend/src/services/access.js backend/src/services/courseService.js backend/src/services/groupService.js backend/src/services/invitationService.js backend/src/controllers/courseController.js backend/src/controllers/groupController.js backend/src/database/createAdmin.js backend/src/database/migrate.js
git commit -m "feat: implement course management and enrollment" -m "Migrations 002-003 (courses, enrolment, course-scoped groups, individual/group types, leader acknowledgement, progress view) with Round 1 data back-fill; course and group services with ownership checks."
```

### Commit 3: `feat: add student and professor course dashboards`

```powershell
git add -- frontend/src/services/index.js frontend/src/App.jsx frontend/src/layouts frontend/src/components/dashboard/CourseCard.jsx frontend/src/components/modals/CourseFormModal.jsx frontend/src/components/modals/JoinCourseModal.jsx frontend/src/components/common/DashboardCard.jsx frontend/src/components/charts/Charts.jsx frontend/src/pages/student/Dashboard.jsx frontend/src/pages/student/Courses.jsx frontend/src/pages/student/CourseDetail.jsx frontend/src/pages/student/MyGroup.jsx frontend/src/pages/student/CreateGroup.jsx frontend/src/pages/student/Invitations.jsx frontend/src/pages/admin/Dashboard.jsx frontend/src/pages/admin/Courses.jsx frontend/src/pages/admin/CourseDetail.jsx
git commit -m "feat: add student and professor course dashboards" -m "Student and professor dashboards, clickable course cards, course pages, join-course and course-form modals, course-scoped group pages, new navigation and API client."
```

### Commit 4: `feat: support individual and group assignments`

```powershell
git add -- backend/src/models/assignmentModel.js backend/src/services/assignmentService.js backend/src/controllers/assignmentController.js backend/src/validators/index.js frontend/src/pages/admin/AssignmentForm.jsx frontend/src/pages/admin/ManageAssignments.jsx frontend/src/pages/student/Assignments.jsx frontend/src/pages/student/AssignmentDetails.jsx frontend/src/components/dashboard/AssignmentCard.jsx
git commit -m "feat: support individual and group assignments" -m "Assignments belong to a course and are INDIVIDUAL or GROUP, targeted at all or selected students/groups; professor-owned CRUD with server-side validation; assignment form and student assignment pages."
```

### Commit 5: `feat: implement leader-only group acknowledgement`

```powershell
git add -- backend/src/models/submissionModel.js backend/src/services/submissionService.js backend/src/controllers/submissionController.js backend/src/routes/index.js backend/src/database/seed.js backend/tests
git commit -m "feat: implement leader-only group acknowledgement" -m "Individual acknowledgement per student; group acknowledgement only by the leader, enforced in a locked transaction and reflected for every member; routes, demo seed and API/upgrade tests."
```

### Commit 6: `feat: improve submission progress visualization`

```powershell
git add -- frontend/src/components/common/Badges.jsx frontend/src/components/common/ProgressBar.jsx frontend/src/components/common/CheckCircle.jsx frontend/src/components/dashboard/SubmissionPanel.jsx
git commit -m "feat: improve submission progress visualization" -m "Progress bars, segmented member bars, status badges (pending/submitted/late/overdue), animated completion tick and the leader-only submission panel."
```

### Commit 7: `feat: add professor submission monitoring and filters`

```powershell
git add -- backend/src/controllers/analyticsController.js backend/src/services/analyticsService.js frontend/src/components/dashboard/SubmissionsTable.jsx frontend/src/components/dashboard/InspectSubmissionModal.jsx frontend/src/pages/admin/AssignmentMonitor.jsx frontend/src/pages/admin/SubmissionMonitor.jsx frontend/src/pages/admin/GroupMonitoring.jsx frontend/src/pages/admin/StudentMonitoring.jsx frontend/src/pages/admin/Analytics.jsx frontend/src/test/ui.test.jsx
git commit -m "feat: add professor submission monitoring and filters" -m "Professor-scoped analytics, assignment/course monitoring, submitted/pending/overdue filters, record inspector, group and student monitoring, analytics charts and UI tests."
```

### Commit 8: `docs: update README and application screenshots`

```powershell
git add -- README.md database/ER_DIAGRAM.md docs
git commit -m "docs: update README and application screenshots" -m "Round 2 README, ER diagram and database guide, real screenshots, submission and commit guides."
```

### Commit 9: `build: update deployment and Docker configuration`

```powershell
git add -- .env.example docker-compose.yml
git commit -m "build: update deployment and Docker configuration" -m "Pass link allow-list and DB SSL through Docker Compose; document upgrade-safe production settings in .env.example."
```

## 2. Verify, then push

```powershell
git status                       # "nothing to commit, working tree clean"
git log --oneline -12            # your 9 new commits on top of the older ones
git show --stat HEAD~8           # (optional) inspect the first of the new commits
git push origin main
```
If your branch is not called `main`, use `git branch --show-current` and push that name. If Git asks who you are:
`git config user.name "Daksh Kumar Saxena"` and `git config user.email "you@example.com"`.

After pushing, open https://github.com/Dakshgits/EduSync/commits and confirm the nine commits appear in order. **Do not** use `git push --force`.

## 3. If something goes wrong
- **Wrong file in a commit, not pushed yet:** `git reset --soft HEAD~1` (keeps your files), then stage again.
- **`.env` shows in `git status`:** stop; check `.gitignore` is present in the folder. Never commit `.env`.
- **Start over (nothing pushed):** `git reset --hard origin/main` discards the *commits and edits*, so only do this if you still have the ZIP.
