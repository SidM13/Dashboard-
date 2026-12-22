/** Reads and writes the spreadsheet through the Google Sheets API. Access tokens belong to the host and never pass through here. */
import { dateSerial, LATER, monthInTitle, plain, PROTECTED, SheetError, TAB_KEYS, TABS, type Book, type RawBook, type RawTab, type TabKey } from "./book";
import { config } from "./config";
import type { Host, Step } from "./host";
import type { Change, Value } from "./rules";

function* api<T>(h: Host, path: string, body?: unknown, saving = false): Step<T> {
  const r = yield { url: `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(target(h).spreadsheetId)}${path}`, method: body ? "POST" : "GET", google: true, ...(body ? { body: JSON.stringify(body), type: "application/json" } : {}) };
  if (r.status === 200) return JSON.parse(r.text) as T;
  let error: { status?: string; details?: { reason?: string }[] } | undefined;
  try { error = (JSON.parse(r.text) as { error?: typeof error }).error; } catch { /* not an answer from the Sheets API */ }
  console.error("Google Sheets error:", r.status, error?.status);
  if (error?.details?.some((d) => d.reason === "SERVICE_DISABLED")) throw new SheetError("The Google Sheets API is turned off for this Google Cloud project. Turn it on, wait a minute and try again.");
  if (r.status === 403) throw new SheetError(saving ? `The app isn't allowed to change this spreadsheet. Share it with ${h.account()} as an Editor, and check nothing is protected.` : `The app isn't allowed to open this spreadsheet. Share it with ${h.account()} as an Editor.`);
  if (r.status === 404) throw new SheetError("That spreadsheet wasn't found. Check GOOGLE_SHEET_URL.");
  if (r.status === 429) throw new SheetError("Google is limiting requests right now. Try again in a minute.");
  if (r.status >= 500) throw new SheetError("Google Sheets is having a problem. Try again in a few minutes.", true);
  throw new SheetError("Google Sheets didn't accept the request. Nothing was changed.");
}

interface Props { sheetId: number; title: string; gridProperties?: { columnCount?: number } }
interface About { properties: { title: string }; sheets: { properties: Props; protectedRanges?: { range?: Record<string, number>; warningOnly?: boolean }[] }[] }
const ABOUT = `?fields=${encodeURIComponent("properties.title,sheets(properties(sheetId,title,gridProperties.columnCount),protectedRanges(range,warningOnly))")}`;
/** Protected as a whole, not just some cells or with a warning people can click past. */
const isProtected = (s: About["sheets"][number]) => !!s.protectedRanges?.some((p) => !p.warningOnly && p.range && Object.keys(p.range).every((k) => k === "sheetId"));
interface RawCell { formattedValue?: string; hyperlink?: string; effectiveValue?: { numberValue?: number }; userEnteredValue?: { formulaValue?: string } }
const target = (h: Host) => { const t = config(h).sheet; if (!t) throw new SheetError("No spreadsheet has been chosen. Fill in GOOGLE_SHEET_URL."); return t; };

export function* readBook(h: Host): Step<RawBook> {
  const about = yield* api<About>(h, ABOUT);
  // Only a copy may be opened until the live spreadsheet is approved. This runs before any tab is read.
  if (!h.demo && !config(h).liveApproved && !/\bcopy\b/i.test(about.properties.title)) throw new SheetError("This looks like the live spreadsheet, because its name doesn't include the word copy. Use a copy until testing is finished and approved.");
  const all = about.sheets.map((s) => s.properties), ours = new Map(TAB_KEYS.map((k) => [plain(TABS[k].title), k])), { tabId } = target(h);
  const main = tabId === null ? all.find((s) => !ours.has(plain(s.title))) : all.find((s) => s.sheetId === tabId);
  if (!main) throw new SheetError("The task tab no longer exists in the spreadsheet. Open the right tab and copy its link again.");
  const extra = all.filter((s) => ours.has(plain(s.title))),
    // A link to a monthly tab means every monthly tab. Other tabs are never opened.
    mains = monthInTitle(main.title) ? all.filter((s) => monthInTitle(s.title) && !ours.has(plain(s.title))) : [main], wanted = [...mains, ...extra].map((s) => ({ gridRange: { sheetId: s.sheetId } })),
    parts = "sheets(properties.sheetId,data.rowData.values(formattedValue,hyperlink,effectiveValue.numberValue,userEnteredValue.formulaValue))";
  const data = yield* api<{ sheets?: { properties: { sheetId: number }; data?: { rowData?: { values?: RawCell[] }[] }[] }[] }>(h, `:getByDataFilter?fields=${encodeURIComponent(parts)}`, { dataFilters: wanted, includeGridData: true });
  const tab = ({ sheetId, title }: Props): RawTab => ({ sheetId, title, grid: (data.sheets?.find((x) => x.properties.sheetId === sheetId)?.data?.[0]?.rowData ?? []).map((r) => (r.values ?? []).map((c) => ({
    text: c.formattedValue ?? "", ...(c.effectiveValue?.numberValue !== undefined && { number: c.effectiveValue.numberValue }), ...(c.hyperlink && { link: c.hyperlink }), ...(c.userEnteredValue?.formulaValue && { formula: true }),
  }))) });
  return { title: about.properties.title, mains: mains.map(tab), extra: Object.fromEntries(extra.map((s) => [ours.get(plain(s.title))!, tab(s)])), open: PROTECTED.filter((k) => about.sheets.some((s) => ours.get(plain(s.properties.title)) === k && !isProtected(s))) };
}

const DATE = { numberFormat: { type: "DATE", pattern: "yyyy-mm-dd" } };
/** Text is stored as text, so it can never run as a formula. */
const cell = (v: Value, format: boolean) => (typeof v !== "string" ? { userEnteredValue: { numberValue: dateSerial(v.date) }, ...(format && { userEnteredFormat: DATE }) } : v ? { userEnteredValue: { stringValue: v } } : {});

/** Saves every change together or none of them. Never deletes a row and never touches a cell that isn't listed. */
export function* writeBook(h: Host, changes: Change[]): Step<void> {
  const requests = changes.map((c) => {
    if (c.kind === "append") { const dated = c.values.some((v) => typeof v !== "string"); return { appendCells: { sheetId: c.sheetId, rows: [{ values: c.values.map((v) => cell(v, true)) }], fields: dated ? "userEnteredValue,userEnteredFormat.numberFormat" : "userEnteredValue" } }; }
    return { updateCells: { start: { sheetId: c.sheetId, rowIndex: c.row, columnIndex: c.column }, rows: [{ values: [cell(c.value, !!c.format)] }], fields: c.format && typeof c.value !== "string" ? "userEnteredValue,userEnteredFormat.numberFormat" : "userEnteredValue" } };
  });
  yield* api(h, ":batchUpdate", { requests }, true);
}

/** Adds the app's missing tabs with a heading row, and brings older ones up to date. Only called after a manager approves. */
export function* updateTabs(h: Host, book: Book, first: Partial<Record<TabKey, string[]>>): Step<void> {
  const { sheets } = yield* api<About>(h, ABOUT), used = new Set(sheets.map((s) => s.properties.sheetId));
  const bold = (v: readonly string[], on: boolean) => ({ values: v.map((x) => ({ ...cell(x, false), ...(on && { userEnteredFormat: { textFormat: { bold: true } } }) })) }), HEADING = "userEnteredValue,userEnteredFormat.textFormat.bold";
  // Google lets the account that adds the protection, and the spreadsheet's owner, keep editing.
  const protect = (sheetId: number) => ({ addProtectedRange: { protectedRange: { range: { sheetId }, warningOnly: false, description: "Changed only by the Command Center" } } });
  const added = book.missing.flatMap((k) => {
    let sheetId: number;
    do sheetId = 1 + Math.floor(Math.random() * 2_000_000_000); while (used.has(sheetId));
    used.add(sheetId);
    const { title, columns } = TABS[k];
    return [
      { addSheet: { properties: { sheetId, title, gridProperties: { rowCount: 200, columnCount: columns.length, frozenRowCount: 1 } } } },
      { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, fields: HEADING, rows: [bold(columns, true), ...(first[k] ? [bold(first[k], false)] : [])] } },
      ...(PROTECTED.includes(k) ? [protect(sheetId)] : []),
    ];
  });
  const updated = book.outdated.flatMap((k) => {
    const t = book.tabs[k]!, now = sheets.find((s) => s.properties.sheetId === t.sheetId), lacking = (LATER[k] ?? []).filter((c) => t.columns[c] < 0), short = t.width + lacking.length - (now?.properties.gridProperties?.columnCount ?? 0);
    return [
      ...(lacking.length && short > 0 ? [{ appendDimension: { sheetId: t.sheetId, dimension: "COLUMNS", length: short } }] : []),
      ...(lacking.length ? [{ updateCells: { start: { sheetId: t.sheetId, rowIndex: 0, columnIndex: t.width }, fields: HEADING, rows: [bold(lacking, true)] } }] : []),
      ...(PROTECTED.includes(k) && now && !isProtected(now) ? [protect(t.sheetId)] : []),
    ];
  });
  yield* api(h, ":batchUpdate", { requests: [...added, ...updated] }, true);
}
