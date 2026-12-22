# Final test report

22 December 2026. Only the demo, with made-up data and no backend, is published. Write tests used sample data and a copy of the spreadsheet, never the original.

**Readiness: 80 out of 100.** The code is ready. The live backend and real Google sign-in still have to be tested, and the site should not be published before they are.

| | Count |
|---|---|
| Total | 288 |
| Passed | 280 |
| Failed | 0 |
| Pending | 8 |

| Passed tests | Count |
|---|---|
| Rules, permissions and the finished Apps Script file | 113 |
| Chrome: 44 tests, each through both backends | 88 |
| WebKit, Safari's engine, at computer and phone size, each through both backends | 62 |
| A real copy of the spreadsheet in Google Sheets | 17 |

## Pending
1. Sign-in and sign-out with a real Google account
2. The deployed Google Apps Script backend, called from the site in a browser
3. Sign-in from the published address
4. Firefox
5. Microsoft Edge (it shares Chrome's engine)
6. The Safari app itself, and an iPhone
7. Chrome on an Android phone
8. Reading the original spreadsheet, which needs approval first

## What was tested
| Area | Covered |
|---|---|
| Features | Manager and employee dashboards, cards and windows, profiles, tasks (add, edit, reassign, archive, restore), status, priority, progress, every month from January 2026 to December 2032, search, sorting, filters, comments, links, activity history, all six reports as PDF, Excel and CSV, light and dark |
| Google Sheets | Reading, saving, changes in both directions, automatic and manual refresh, repeated requests saved once, two people saving at once, the same detail changed in both places, lost connections, restart, totals compared with the raw cells |
| Sign-in and permissions | Sample Google accounts: approved and unapproved emails, manager and employee limits, forged, reused and expired sign-ins, direct requests, access removed during a session, sign-out. See [security.md](security.md) |
| Layout | 360, 390, 768, 1024, 1366 and 1920 pixels wide: no sideways scrolling, overlapping controls or cut-off buttons |
| Accessibility | Automatic WCAG 2.1 A and AA checks on every page and the main windows, light and dark, plus keyboard focus and reduced motion. No one has tested with a screen reader |

## Problems found and fixed
| Problem | Severity | Fix |
|---|---|---|
| Sign out in the profile menu did nothing (found in Step 6) | High | Fixed, with a test |
| Every visit made about 60 extra requests to preload other pages | Medium | Pages load when opened: 96 requests down to 36 |
| Monthly Tasks scrolled sideways on small laptops | Medium | Uses the stacked list until there is room for the table |
| Returning to the tab always read the spreadsheet again | Low | Skipped within 15 seconds of the last read |
| The profile button's spoken name didn't match its text | Low | Fixed |

No known critical or high-priority problem is open in the code.

## Security
- No keys, tokens, emails, spreadsheet addresses or private settings in the 81 repository files or 87 built files.
- No known vulnerabilities in the packages (`npm audit`).
- Limits that remain are in [security.md](security.md). The main one: anyone who can open the spreadsheet can read all of it, so share it with managers only, and never keep passwords in it.

## Performance
Production build, with sample data and a backend on the same computer.

| | Cards visible |
|---|---|
| Computer | 0.06 s |
| Slow phone (simulated) | 2.6 s |
| Slow phone, 2,000 tasks (simulated; answers not compressed) | 6.2 s |

- Dashboard scripts: 258 KB compressed. The page doesn't shift while loading.
- PDF and Excel tools load only when used. There are no photos to optimise, and every package is in use.
- With the real copy, the local backend read everything in 0.5 s and saved in 1.4 s. Apps Script will be slower, and hasn't been measured.

## GitHub Pages
| Check | Result |
|---|---|
| Build for `/Dashboard-/`, files, page addresses, 404 page | Passed |
| Files kept out of the repository by `.gitignore` | Passed |
| Workflow: checks on every push, then publishes | See the Actions tab |
| Site address added to the Google sign-in settings | Done, not tested yet |
| `API_URL` and `GOOGLE_CLIENT_ID` repository variables | Not set |
| Pages turned on | Done |

## Left to do by hand
1. In Apps Script, run `setup` and allow the two permissions.
2. Deploy it as a web app, then test it from the site.
3. Sign in with a real manager account and a real employee account.
4. Add each person as a Google test user, or press Publish app in Google Auth Platform.
5. After approval: push the code, set the two repository variables, turn on Pages and run the workflow.
6. With separate approval: connect the original spreadsheet and approve its extra tabs.
