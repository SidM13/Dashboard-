const until = async (f, what) => { for (const end = Date.now() + 8000; Date.now() < end; ) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error("never happened: " + what); };
const text = (e) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const named = (e) => e.getAttribute("aria-label") || (e.id && text(document.querySelector(`label[for="${CSS.escape(e.id)}"]`))) || text(e.closest("label")) || text(e);
const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
const get = (sel, name, root = document) => until(() => [...root.querySelectorAll(sel)].find((e) => shown(e) && (!name || (name instanceof RegExp ? name.test(named(e)) : named(e) === name))), `${sel} ${name}`);
// Checks that the thing being pressed is really on top at that point, then presses it.
const press = async (e) => { e.scrollIntoView({ block: "center", behavior: "instant" }); await new Promise((r) => setTimeout(r, 250)); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y); if (!top || !(e.contains(top) || top.contains(e))) throw new Error(`"${named(e)}" is covered by ${top?.outerHTML.slice(0, 90)}`); const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerType: "mouse" }; e.dispatchEvent(new PointerEvent("pointerdown", o)); e.dispatchEvent(new MouseEvent("mousedown", o)); e.focus?.(); e.dispatchEvent(new PointerEvent("pointerup", o)); e.dispatchEvent(new MouseEvent("mouseup", o)); e.click(); };
const type = (e, v) => { Object.getOwnPropertyDescriptor(e.tagName === "SELECT" ? HTMLSelectElement.prototype : e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
const has = (t, root = () => document.body) => until(() => text(root()).includes(t), `the text "${t}"`);
const fits = () => { const n = document.documentElement.scrollWidth - innerWidth; if (n > 0) throw new Error(`${n}px of sideways scrolling`); };
const dialog = () => document.querySelector('[role="dialog"]');
//# sign-in page
await has("Choose a sample account"); fits();
//# sign in (leaves the page)
window.standInSignIn("arjun@demo.test");
//# dashboard shows employee cards
await until(() => document.querySelectorAll("[data-employee]").length >= 4, "cards"); fits();
//# a card opens its details
await press(await get('[data-employee="Maya Okafor"] button', "Maya Okafor")); await until(dialog, "window"); await has("Marketing Lead", dialog); await has("Next Deadline", dialog);
//# a task can be added
await press(await get("button", "Manage Tasks", dialog())); await press(await get("button", /^Add New Task/, dialog())); type(await get("input", /^Task \/ deliverable/, dialog()), "Made in WebKit"); await press(await get("button", "Add task", dialog())); await has("Made in WebKit", dialog); await has("Task added");
//# a status change is saved
await press(await get("button", "Mark Made in WebKit complete", dialog())); await until(() => ![...dialog().querySelectorAll("button")].some((b) => named(b) === "Mark Made in WebKit complete"), "completed");
//# the window closes
await press(await get("button", "Close", dialog())); await until(() => !dialog(), "closed");
//# months and years change
await press(await get("button", "2032")); await until(() => text(document.querySelector("h1")).includes("2032"), "2032"); await has("No tasks recorded"); await press(await get("button", "Current Month"));
//# dark mode
await press(await get("button", "Switch to dark mode")); await until(() => document.documentElement.dataset.theme === "dark", "dark");
//# sync now
if (innerWidth < 1024) throw new Error("SKIPPED"); { await press(await get("button", "Sync Now")); await has("Up to date with the spreadsheet"); }
//# open Monthly Tasks
if (innerWidth < 1024) await press(await get("button", "Open navigation")); await press(await get("a", "Monthly Tasks")); await until(() => location.pathname.endsWith("/tasks/"), "tasks page"); await has("CRM Pipeline Cleanup"); fits();
//# search
type(await get("input", "Search tasks"), "no such task"); await has("No tasks to show"); type(await get("input", "Search tasks"), "");
//# open Reports
if (innerWidth < 1024) await press(await get("button", "Open navigation")); await press(await get("a", "Reports")); await until(() => location.pathname.endsWith("/reports/"), "reports page"); await has("Progress by employee"); fits();
//# PDF, Excel and CSV are created
const made = []; const real = URL.createObjectURL; URL.createObjectURL = (b) => { made.push(b); return real.call(URL, b); }; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
for (const [f, sig] of [["PDF", "%PDF"], ["Excel (.xlsx)", "PK"], ["CSV", "Mo"]]) { const n = made.length; await press(await get("button", "Download")); await press(await get('[role="menuitem"]', f)); await until(() => made.length > n, f); const s = await made.at(-1).text(); if (!s.replace(/^\uFEFF?"/, "").startsWith(sig)) throw new Error(`${f} starts with ${s.slice(0, 6)}`); await until(() => [...document.querySelectorAll("button")].some((b) => text(b) === "Download" && !b.disabled), "ready again"); }
//# no errors on the pages
if (window.__errors.length) throw new Error(window.__errors.slice(0, 3).join(" | "));
//# back to the dashboard
if (innerWidth < 1024) await press(await get("button", "Open navigation")); await press(await get("a", "Dashboard")); await until(() => document.querySelector("[data-employee]"), "cards");
//# sign out (leaves the page)
await press(await get("button", /profile menu/)); await press(await get('[role="menuitem"]', "Sign out"));
//# signed out
await has("Choose a sample account"); if (localStorage.getItem("nex3-session")) throw new Error("session kept");
