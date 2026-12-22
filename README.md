# NEX3 AI Command Center

A dashboard for assigning work and seeing every employee's progress at a glance. Managers see the whole team; employees see and update their own tasks. Google Sheets is the only database, so the team's spreadsheet stays the source of truth.

**Live demo:** https://sidm13.github.io/Dashboard-/

The demo needs no account. Its people and tasks are made up, and it runs entirely in your browser: it isn't connected to Google Sheets, and changes stay on your device. Choose Arjun Mehta to see what a manager sees, or anyone else to see what an employee sees.

## Key features
- A card for each employee, with progress, status and tasks, that opens a detailed window
- Add, edit, reassign, archive and restore tasks, with priorities, due dates, links, notes and comments
- Every month from 2026 to 2032, with search, sorting and filters
- Two-way sync with Google Sheets: refreshes by itself, and asks before replacing something changed in both places
- Reports as PDF, Excel and CSV
- A history of who changed what
- Light and dark themes, on computers, tablets and phones

## Technology
| Part | Built with |
|---|---|
| Website | Next.js, React, TypeScript and Tailwind CSS, exported as plain files |
| Hosting | GitHub Pages, published by GitHub Actions |
| Backend | Google Apps Script web app, built from TypeScript |
| Database | Google Sheets |
| Sign-in | Google Identity Services |
| Tests | Vitest, Playwright and axe |

## How it fits together
```
Browser  ->  website (GitHub Pages, plain files)
         ->  backend (Google Apps Script)  ->  Google Sheets
```

The website holds no data and no credentials. It can be public because it is empty until the backend answers.

- **Google Sheets.** The backend reads the monthly task tabs and changes only the cells of the task being edited. Profiles, comments and history live in extra tabs that a manager approves first.
- **Sign-in.** People use their Google account. The backend confirms it with Google, checks that the email is approved, and gives a 12-hour session. It checks the person's role on every request, so the rules don't depend on what the page shows.

## Try it with sample data
You need Node.js 22.

```bash
npm install
npm run demo
```

Open http://localhost:3000. Nothing reaches Google.

## Run it on your computer with a copy of your spreadsheet
1. **Copy the spreadsheet.** File, Make a copy. Keep the word "copy" in its name: until you approve the live one, the app opens nothing else.
2. **Create a Google Cloud project** and enable the **Google Sheets API**.
3. **Create a service account** with no roles. Add a JSON key and save it as `secrets/google.json`. Share the copy with the service account's address as an Editor. This key is only for your computer; the live site doesn't use one.
4. **Set up sign-in.** In Google Auth Platform, choose External and add your address as a test user. Under Clients, create a **Web application** with these *Authorized JavaScript origins*: `http://localhost`, `http://localhost:3000` and, for the live site, `https://YOUR-NAME.github.io`. No redirect address or client secret is needed.
5. **Fill in the settings.** Copy `.env.example` to `.env.local` and fill it in.
6. Run `npm run dev` and open http://localhost:3000. Use `localhost`, not `127.0.0.1`, because Google only accepts the registered address.

## The extra tabs
The app starts read-only. In **Settings, Google Sheets**, a manager can approve these tabs, and only then can the app save anything:

| Tab | Holds |
|---|---|
| Nex3 Employees | Profiles, and who has manager or employee access |
| Nex3 Task Details | Descriptions, assigned and completion dates, archived tasks |
| Nex3 Comments | Comments |
| Nex3 Activity | Who changed what, and when |
| Nex3 Settings | Departments, categories, time zone and other choices |

Share the spreadsheet only with managers. Anyone who can open it can read every tab, and anyone who can edit it can change access. Employees use the app and don't need the spreadsheet.

## Going live
### 1. The backend, in Google Apps Script
1. Run `npm run build:backend`. It makes `dist-backend/Code.gs` and `dist-backend/appsscript.json`.
2. At https://script.google.com, signed in as someone who can edit the spreadsheet, create a **new project**. Don't start from the spreadsheet's Extensions menu: a script attached to the sheet lets every editor read its settings.
3. Paste `Code.gs` over the code there. In Project Settings, turn on "Show appsscript.json manifest file" and paste that file too.
4. In **Project Settings, Script Properties**, add `GOOGLE_CLIENT_ID`, `GOOGLE_SHEET_URL`, `MANAGER_EMAIL` and `MANAGER_NAME`. Start with the copy. `SESSION_HOURS` (1 to 168, normally 12) and `REQUESTS_PER_MINUTE` (normally 90 for each person) are optional.
5. Choose the function **setup** and press Run. Google asks for permission and warns that the app isn't verified, because it's your own. It makes the session secret and reports whether the spreadsheet opened. The permission covers every spreadsheet that account can open, but the code only opens the one in `GOOGLE_SHEET_URL`.
6. **Deploy, New deployment, Web app.** Execute as: **Me**. Who has access: **Anyone**. The address has to be reachable for sign-in to work; without a valid sign-in it returns no data. Copy the address ending in `/exec`.

After changing the code, use Deploy, Manage deployments, Edit, **New version**, so the address stays the same.

### 2. The website, on GitHub Pages
1. In the repository, open Settings, Pages, and set Source to **GitHub Actions**.
2. In Settings, Secrets and variables, Actions, **Variables**, add `API_URL` (the `/exec` address) and `GOOGLE_CLIENT_ID`. Both are public values. Never put a password or key there.
3. Push to `main`. GitHub runs every check, then publishes if they pass. Until `API_URL` is set it publishes the demo instead of the real site. To publish again without a change, open Actions, "Check and publish the site", **Run workflow**.

The site's folder name comes from the repository's name, so `Dashboard-` is served at `/Dashboard-/`.

### 3. More people
While sign-in is in Testing, only people listed as test users in Google Auth Platform can sign in. To lift that, press Publish app there. The app asks only for a name and email, which Google doesn't review.

### 4. Who can sign in
A Google account needs two things: a profile in **Employee Management** with that email, Active, and Manager or Employee access; and, while sign-in is in Testing, a place on Google's test user list. Everyone else sees the no-access page and gets no session.

### 5. Moving from the copy to the live spreadsheet
Test everything on the copy first. Then change `GOOGLE_SHEET_URL` and add `LIVE_SHEET_APPROVED` with the value `yes`, in Script Properties for the live site or `.env.local` for your computer. The extra tabs need approving again in Settings.

## Looking after the site
| To do this | Do this |
|---|---|
| Change the website | Edit, run `npm test` and `npm run test:e2e`, then push to `main`. It publishes itself in a few minutes |
| Undo a bad version | `git revert` the change and push |
| Change the backend | `npm run build:backend`, paste `Code.gs` into the Apps Script project, then Deploy, Manage deployments, Edit, **New version**. The address stays the same |
| See backend errors | Apps Script, Executions |
| Sign everyone out | Delete `SESSION_SECRET` in Script Properties and run `setup` again |
| Start a new month | Duplicate a month's tab in the spreadsheet, rename it and clear its tasks |
| Update packages | `npm outdated`, `npm update`, `npm audit`, then run the tests. Every few months is enough |
| Get old data back | In the spreadsheet: File, Version history |

## Privacy
- This repository and the website's files are public. `npm run check:public` stops credentials, email addresses and spreadsheet links from being published, and GitHub runs it on every push.
- Never commit `.env.local`, `secrets/` or exported reports.
- A sign-in lasts 12 hours and stays in the browser until then or until sign-out. Access is looked up on every request, so removing someone works at once.
- Share the spreadsheet with managers only: anyone who can open it can read everything in it.
- [docs/security.md](docs/security.md) has the permissions table and known limits. [docs/qa-report.md](docs/qa-report.md) has the final test report.

## How the spreadsheet is used
- Tasks can be on one tab, or on a tab for each month whose name starts with the month, like "DEC Tasks & Deliverables". Link to any one of the monthly tabs and the app reads them all. Other tabs, such as logs, are never read.
- With monthly tabs, a task belongs to its tab's month, and Task IDs only need to be different within a tab. Add the year to the tab's name ("DEC 2026 Tasks") so the app never has to work it out.
- New tasks fill numbered blank rows first. To start a new month, duplicate a tab in the spreadsheet, rename it and clear its tasks.
- Each task tab needs these headings, in any order: Task ID, Category, Task / Deliverable, Assignee, Priority, Status, Due Date, Delivery Link / Notes (or Deliverable Link / Notes). Only cells under these headings are changed, and rows are never deleted.
- A change in the app is saved straight away. A change in the spreadsheet appears in the app within about a minute, or at once with Sync Now.
- Anyone named under Assignee gets a card, but can't sign in until a manager adds their email and access.
- Assignees are matched by name, so every name must be different. Renaming someone in the app also renames them on their tasks.
- If a detail changed in the sheet while you were editing it, nothing is saved until you choose which version to keep.
- Rows with no Task ID, a repeated ID, or a date like 03/04/2026 that could mean two things are listed in Settings instead of guessed.
- Work marked done directly in the sheet has no completion date, because nobody recorded one.
- Which notifications you've read is remembered per browser.

## Everyday use
| To do this | Go here |
|---|---|
| See someone's tasks | Dashboard, click their card |
| Add, edit or delete a task | Their card, then Manage Tasks |
| Change a status quickly | Their card, then Update Status |
| Restore a deleted task | Historical Archive, choose "Deleted (archived)", then Restore |
| Add a person or change a manager | Employee Management |
| Let someone sign in | Employee Management, Edit, then add their Google address and access |
| End someone's access | Employee Management, Deactivate (works at once) |
| Download PDF, Excel or CSV | Reports |
| Export data | Settings |

## How numbers are counted
- Tasks belong to the month they are **due**, or to their tab's month if the spreadsheet has monthly tabs. Tasks with no due date are listed separately and don't count toward a month.
- Completion = completed ÷ assigned. It shows 100% only when everything is done.
- Overdue = past the due date and not completed. An overdue task is counted only as overdue, not also as in progress or pending.
- Pending = Not Started or Blocked. In progress = In Progress or Under Review.
- Deleted tasks are archived and leave all totals.

## Limits
Google allows about 60 sheet reads a minute for the account that runs the backend. Each open tab uses about three, so roughly 20 people can have the app open at once. Saving takes a few seconds, because the backend reads the sheet, saves, then reads it again to check.

## For developers
- `backend/core`: the whole backend, shared by both places it runs. `book.ts` turns the spreadsheet into tasks and people, `rules.ts` decides who may see and change what, `service.ts` makes one change at a time, `api.ts` is the only way in
- `backend/apps-script`: the live version. `backend/local`: the same code on your computer
- `src/demo`: the public demo, which runs the backend code in the browser on a pretend spreadsheet
- `src`: the website. `src/lib/client.ts` is the only file that calls the backend
- Tests use a stand-in for Google on this computer and never touch a real spreadsheet
- `npm test` (rules and the built Apps Script file), `npm run test:e2e` (browser, needs Google Chrome), `NEXT_PUBLIC_DEMO=yes NEXT_PUBLIC_BASE_PATH=/Dashboard- npm run build` then `npm run test:demo` (the demo), `npm run test:safari` (Safari's engine, only on a Mac with Xcode's command line tools), `npm run typecheck`, `npm run lint`, `npm run check:public`
