import type { Host } from "./host";
import { parseLink } from "./link";

const whole = (text: string, low: number, high: number, usual: number) => { const n = Number(text || NaN); return Number.isInteger(n) && n >= low && n <= high ? n : usual; };
export const config = (h: Host) => ({
  clientId: h.setting("GOOGLE_CLIENT_ID"), sheet: parseLink(h.setting("GOOGLE_SHEET_URL")), liveApproved: h.setting("LIVE_SHEET_APPROVED") === "yes",
  managerEmail: h.setting("MANAGER_EMAIL").toLowerCase(), managerName: h.setting("MANAGER_NAME"), secret: h.setting("SESSION_SECRET"),
  sessionHours: whole(h.setting("SESSION_HOURS"), 1, 168, 12), perMinute: whole(h.setting("REQUESTS_PER_MINUTE"), 10, 10_000, 90),
});

/** What still has to be filled in. Names only, never values. */
export function setupProblems(h: Host): string[] {
  const c = config(h), out: string[] = [];
  if (!c.clientId) out.push("GOOGLE_CLIENT_ID is blank");
  if (!c.sheet) out.push("GOOGLE_SHEET_URL is blank or isn't a Google Sheets link");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.managerEmail)) out.push("MANAGER_EMAIL is blank or isn't an email address");
  if (c.secret.length < 32) out.push("SESSION_SECRET is blank or shorter than 32 characters");
  return out;
}
