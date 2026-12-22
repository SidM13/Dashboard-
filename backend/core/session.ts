/** Signed, tamper-proof sessions. They say only who signed in; what that person may do is looked up on every request. */
import { SheetError } from "./book";
import { config } from "./config";
import type { Host, Step } from "./host";
import { add, count, SlowDown, spend } from "./limits";
import { RuleError } from "./rules";

export interface Session { email: string; id: string; /** Seconds since 1970. */ exp: number }
/** Takes the same time wherever the first difference is. */
function same(a: string, b: string) { let d = a.length ^ b.length; for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i); return d === 0; }

export function seal(h: Host, email: string, seconds = config(h).sessionHours * 3600) {
  const { secret } = config(h);
  if (secret.length < 32) throw new Error("SESSION_SECRET is missing");
  const body = encodeURIComponent(JSON.stringify({ email, id: h.uuid(), exp: Math.floor(Date.now() / 1000) + seconds } satisfies Session));
  return `${body}.${h.sign(`session.${body}`, secret)}`;
}
/** The session, or null when it was altered, has run out or was signed out. */
export function unseal(h: Host, value: unknown): Session | null {
  const { secret } = config(h);
  if (typeof value !== "string" || value.length > 2000 || secret.length < 32) return null;
  const dot = value.lastIndexOf("."), body = value.slice(0, dot);
  if (dot < 1 || !same(value.slice(dot + 1), h.sign(`session.${body}`, secret))) return null;
  try { const s = JSON.parse(decodeURIComponent(body)) as Session; return s.id && s.exp > Date.now() / 1000 && !h.ended(s.id) ? s : null; } catch { return null; }
}

const WINDOW = 600, BAD_LIMIT = 30, SIGN_IN_LIMIT = 20;
/** Checks a Google sign-in with Google itself and returns the verified email. The person's Google password never reaches the app. */
export function* verify(h: Host, credential: unknown): Step<string> {
  const refuse = (why = "Google couldn't confirm your account. Try again."): never => { throw new RuleError(why); };
  if (typeof credential !== "string" || !/^[\w.-]{20,5000}$/.test(credential)) return refuse();
  // Apps Script can't tell where a request comes from, so failed sign-ins are limited for everyone together. People already signed in aren't affected.
  if (count(h, "bad", "all", WINDOW) >= BAD_LIMIT) throw new SlowDown();
  const used = `used.${h.sign(`used.${credential}`, config(h).secret)}`, bad = (why?: string) => { add(h, "bad", "all", WINDOW); return refuse(why); };
  if (h.recall(used)) return bad("That sign-in was already used. Sign in again.");
  const r = yield { url: "https://oauth2.googleapis.com/tokeninfo", method: "POST", type: "application/x-www-form-urlencoded", body: `id_token=${encodeURIComponent(credential)}` };
  if (r.status === 429 || r.status >= 500) throw new SheetError("Google's sign-in isn't answering. Try again in a minute.");
  if (r.status !== 200) return bad();
  const c = JSON.parse(r.text) as Record<string, string | boolean | undefined>, now = Date.now() / 1000;
  const ok = ["https://accounts.google.com", "accounts.google.com"].includes(String(c.iss)) && c.aud === config(h).clientId && Number(c.exp) > now && c.email && String(c.email_verified) === "true";
  if (!ok) return bad();
  // Only a sign-in made just now counts, and only once, so a copy of it is no use to anyone.
  if (!(Number(c.iat) > now - 300)) return bad("That sign-in took too long. Try again.");
  h.remember(used, "1", WINDOW);
  const email = String(c.email).toLowerCase();
  spend(h, "in", email, SIGN_IN_LIMIT, WINDOW);
  return email;
}
