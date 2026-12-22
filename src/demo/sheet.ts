/** A pretend Google Sheet: answers the few Sheets API requests the backend makes. Used by the public demo and by the tests. */
import { TASK_TAB, type Cell, type Tab } from "./sample";

export interface Book { title: string; tabs: Tab[] }
const day = (n: number) => new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);
interface RowData { values?: { userEnteredValue?: { stringValue?: string; numberValue?: number } }[] }
interface Req { addProtectedRange?: { protectedRange: { range: { sheetId: number } } }; appendDimension?: { sheetId: number; length: number }; addSheet?: { properties: { sheetId: number; title: string; gridProperties: { columnCount: number } } }; appendCells?: { sheetId: number; rows: RowData[] }; updateCells?: { start: { sheetId: number; rowIndex: number; columnIndex: number }; rows: RowData[] } }
const values = (r: RowData): Cell[] => (r.values ?? []).map((v) => v.userEnteredValue?.numberValue ?? v.userEnteredValue?.stringValue ?? null);
/** Like Google, applies every request or none. Returns null when one can't be applied. */
function apply(tabs: Tab[], requests: Req[]): Tab[] | null {
  const next = structuredClone(tabs), find = (id: number) => next.find((t) => t.sheetId === id);
  for (const r of requests) {
    if (r.addSheet) { const p = r.addSheet.properties; if (find(p.sheetId) || next.some((t) => t.title === p.title)) return null; next.push({ sheetId: p.sheetId, title: p.title, rows: [], columns: p.gridProperties.columnCount }); continue; }
    if (r.addProtectedRange) { const t = find(r.addProtectedRange.protectedRange.range.sheetId); if (!t || t.locked) return null; t.locked = true; continue; }
    if (r.appendDimension) { const t = find(r.appendDimension.sheetId); if (!t) return null; t.columns = (t.columns ?? 26) + r.appendDimension.length; continue; }
    if (r.appendCells) {
      const t = find(r.appendCells.sheetId);
      if (!t) return null;
      while (t.rows.length && t.rows.at(-1)!.every((c) => c === null || c === "")) t.rows.pop();
      t.rows.push(...r.appendCells.rows.map(values)); continue;
    }
    const u = r.updateCells, t = u && find(u.start.sheetId);
    if (!u || !t || u.rows.some((x) => u.start.columnIndex + values(x).length > (t.columns ?? 26))) return null;
    u.rows.forEach((row, i) => { const at = u.start.rowIndex + i; while (t.rows.length <= at) t.rows.push([]); values(row).forEach((v, j) => { const c = u.start.columnIndex + j; while (t.rows[at].length <= c) t.rows[at].push(null); t.rows[at][c] = v; }); });
  }
  return next.some((t) => t.rows.some((r) => r.some((c) => typeof c === "string" && c.length > 50_000))) ? null : next;
}

export const save = (b: Book, body: string) => apply(b.tabs, (JSON.parse(body) as { requests: Req[] }).requests);
export const about = (b: Book) => ({ properties: { title: b.title }, sheets: b.tabs.map((t) => ({ properties: { sheetId: t.sheetId, title: t.title, gridProperties: { columnCount: t.columns ?? 26 } }, ...(t.locked && { protectedRanges: [{ range: { sheetId: t.sheetId } }] }) })) });
const shown = (t: Tab, v: Cell) => {
  if (v === null || v === "") return {};
  if (typeof v === "number") return { formattedValue: t.sheetId === TASK_TAB || /Tasks & Deliverables/.test(t.title) ? day(v) : String(v), effectiveValue: { numberValue: v } };
  return v.startsWith("=") && v.endsWith("()") ? { formattedValue: "formula", userEnteredValue: { formulaValue: v } } : { formattedValue: v };
};
/** The tabs asked for, or null when one doesn't exist. */
export function read(b: Book, body: string) {
  const wanted = (JSON.parse(body) as { dataFilters: { gridRange: { sheetId: number } }[] }).dataFilters.map((f) => f.gridRange.sheetId);
  if (wanted.some((id) => !b.tabs.some((t) => t.sheetId === id))) return null;
  return { sheets: b.tabs.filter((t) => wanted.includes(t.sheetId)).map((t) => ({ properties: { sheetId: t.sheetId }, data: [{ rowData: t.rows.map((r) => ({ values: r.map((v) => shown(t, v)) })) }] })) };
}
