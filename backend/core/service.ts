import type { SyncInfo } from "../../src/lib/types";
import { parseBook, SheetError, TABS, type Book } from "./book";
import { config } from "./config";
import { readBook, updateTabs, writeBook } from "./google";
import type { Host, Step } from "./host";
import { firstRows, memberOf, RuleError, type Ctx, type Outcome } from "./rules";

/** The spreadsheet as it is now. `at` is when reading began, so an older copy is never mistaken for a newer one. */
export interface Reading { book: Book; at: string }
export function* current(h: Host): Step<Reading> {
  const at = new Date().toISOString(), c = config(h);
  return { book: parseBook(yield* readBook(h), { email: c.managerEmail, name: c.managerName || c.managerEmail.split("@")[0], timeZone: h.timeZone }), at };
}

export function syncInfo(h: Host, { book, at }: Reading, manager: boolean): SyncInfo {
  const link = config(h).sheet!;
  return {
    state: h.demo ? "demo" : "connected", lastSync: at, canWrite: !book.missing.length,
    ...(manager && { message: "", title: book.title, tab: book.mains.length > 1 ? `${book.mains.length} monthly tabs` : `${book.mains[0].title} tab`, issues: book.issues, unnumbered: book.unnumbered.length, missingTabs: book.missing.map((k) => ({ title: TABS[k].title, holds: TABS[k].holds })), outdatedTabs: book.outdated.map((k) => TABS[k].title),
      url: h.demo ? undefined : `https://docs.google.com/spreadsheets/d/${link.spreadsheetId}/edit#gid=${(book.mains.find((t) => t.sheetId === link.tabId) ?? book.mains[0]).sheetId}` }),
  };
}

/** Makes one change, starting from what the spreadsheet says now. The host lets only one of these run at a time. */
export function* change(h: Host, email: string, rule: (c: Ctx) => Outcome, requestId: string): Step<Reading> {
  const before = yield* current(h), { book } = before, me = memberOf(book, email);
  if (!me) throw new RuleError("NO_ACCESS");
  // The browser repeats a request when no answer arrives. Its ID is already here if the first try was saved.
  if (requestId && [...book.activity, ...book.employees].some((x) => x.id === requestId)) return before;
  let first = requestId;
  const newId = () => { const id = first || h.uuid(); first = ""; return id; };
  const o = rule({ book, me, now: new Date(), newId });
  if (!o.changes.length) return before;
  let unsure: SheetError | null = null;
  try { yield* writeBook(h, o.changes); } catch (e) { if (!(e instanceof SheetError && e.unsure)) throw e; unsure = e; }
  let after: Reading;
  try { after = yield* current(h); }
  catch { throw new SheetError(unsure ? "The connection to Google dropped, so it isn't certain this was saved. Check before trying again." : "Saved, but the spreadsheet couldn't be read again. Refresh in a moment."); }
  // No answer from Google: the history line shows whether the change arrived, so it is never saved twice.
  if (unsure && !o.entries.every((id) => after.book.activity.some((a) => a.id === id))) throw unsure;
  if (o.check && !o.check(after.book)) throw new SheetError("Someone was editing the spreadsheet at the same moment. Check this item in the app and in the sheet before going on.");
  return after;
}

export function* setUpTabs(h: Host, email: string): Step<Reading> {
  const before = yield* current(h), me = memberOf(before.book, email);
  if (me?.access !== "admin") throw new RuleError("Only a manager can do that.");
  if (!before.book.missing.length && !before.book.outdated.length) return before;
  yield* updateTabs(h, before.book, firstRows(me, new Date()));
  return yield* current(h);
}
