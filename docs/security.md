# Security report: sign-in, permissions and GitHub Pages

Tested on 22 December 2026 with sample data, and with a copy of the spreadsheet. The live spreadsheet has not been opened.

## Who can do what
The backend checks every one of these on every request. Hiding a button is never the protection.

| | Manager | Employee | Anyone else |
|---|---|---|---|
| Open the dashboard | Yes | Yes | No, and no session is given |
| See tasks | All | Only their own, not archived | No |
| See employee profiles | All | Their own, plus their manager's name and title | No |
| Add, assign, reassign, archive, restore tasks | Yes | No | No |
| Change a task's name, dates, priority, category | Yes | No | No |
| Change status | Yes | Their own tasks. Settings decides whether they may mark work complete | No |
| Add a delivery link or notes | Yes | Their own tasks | No |
| Comment | Any task | Their own tasks | No |
| See progress | Everyone's | Their own | No |
| Manage profiles and who has access | Yes | No | No |
| Reports and exports | Yes | No | No |
| Activity history | All | Their own tasks, without other people's emails | No |
| Settings and spreadsheet tabs | Yes | No | No |

A manager can't remove their own manager access. The manager named in `MANAGER_EMAIL` always keeps it.

## How it works
- **Sign-in.** Google confirms the account. The backend asks Google to verify it, then checks that it was made for this app, in the last five minutes, and hasn't been used before.
- **Approved accounts.** The Email, Access and Active columns of the Nex3 Employees tab are the list. Managers change it in Employee Management. It is looked up on every request, so removing someone works at once.
- **Sessions.** Signed by the backend, so they can't be altered. They last 12 hours (`SESSION_HOURS`, 1 to 168) and stay in the browser when the tab is closed. Signing out ends that session on the backend and in every tab of that browser.
- **Limits.** 90 requests and 30 saves a minute for each person (`REQUESTS_PER_MINUTE`), 20 sign-ins for each person and 30 failed sign-ins in total every 10 minutes.
- **History.** Each change records the email, action, Task ID, old and new values, and time in the Nex3 Activity tab. That tab and Nex3 Employees are protected: only the app's account and the spreadsheet's owner can edit them.

## Test results
| Test | How it was tested | Result |
|---|---|---|
| Manager sign-in | Browser, sample Google | Passed |
| Employee sign-in | Browser, sample Google | Passed |
| Sign-in with a real Google account | | **Not tested yet** |
| Unapproved email | Browser and requests; no session given | Passed |
| Forged, reused, old or wrong-app sign-ins | Browser and requests; a made-up one was also refused by the real Google | Passed |
| Employee limits | 11 forbidden manager actions, plus 6 on the real copy; nothing changed | Passed |
| Requests sent directly to the backend | No session, altered session, unknown action, oversized or broken request | Passed |
| Session runs out | Requests, on the real copy too | Passed |
| Sign-out | Browser with two tabs; a saved copy of the session stopped working | Passed |
| Access removed during a session | Real copy; stopped on the next request | Passed |
| Reading and saving | Real copy; only the test task's row changed in the task tabs | Passed |
| Limits | Requests; refused before Google was contacted, other people unaffected | Passed |
| Same detail edited in both places | Browser; nothing is saved until someone chooses | Passed |

The full counts are in [qa-report.md](qa-report.md).

## GitHub Pages
| Check | Result |
|---|---|
| All pages work under `/Dashboard-/`, opened directly or refreshed | Passed |
| Sign-in, sign-out and no-access pages go to the right address there | Passed |
| Unknown address shows the site's own 404 page | Passed |
| The finished `Code.gs` works across sites, with a redirect after each request and no answer to browser permission checks | Passed in a local imitation of Apps Script |
| No keys, emails, spreadsheet links or backend code in the built site | Passed (`npm run check:public`) |
| The site calling the real Google Apps Script | **Not tested yet; needs a deployment** |

Google documents the redirect. It doesn't document how browsers may call Apps Script from another site, so the last line has to be checked for real, including in Chrome on a phone.

## Known limits
- **Anyone who can open the spreadsheet can read all of it**, whatever the app shows them, and editors can change tasks there. Share it with managers only. Changes made directly in the spreadsheet aren't in the activity history; use File, Version history.
- **Apps Script can't see where a request comes from.** It can't block one computer or refuse other websites. A valid session is always needed, but someone could fill the failed sign-in limit and delay new sign-ins by up to 10 minutes. People already signed in aren't affected.
- Limits are approximate when many requests arrive together.
- Google describes the address used to verify sign-ins as meant for low volumes. That suits a small team.
- On a developer's computer, sign-outs are forgotten when the backend restarts. The live backend keeps them.
