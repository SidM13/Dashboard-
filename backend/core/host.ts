/**
 * The backend runs in two places: Google Apps Script when live, and a small server on this computer for development.
 * Everything here is shared. A host supplies only what differs: settings, signing, IDs and how a request is sent.
 * Apps Script can't wait for promises, so shared code asks for each request with `yield` and the host sends it.
 */
import { SheetError } from "./book";

export interface Call { url: string; method: "GET" | "POST"; body?: string; type?: string; /** Send with the spreadsheet's access token. */ google?: boolean }
export interface Reply { status: number; text: string }
export type Step<T> = Generator<Call, T, Reply>;
export interface Host {
  setting(name: string): string;
  /** HMAC-SHA256 of the text, in web-safe base64 without padding. */
  sign(text: string, secret: string): string;
  uuid(): string;
  /** Who the spreadsheet has to be shared with, for error messages. */
  account(): string;
  /** Short-term memory. It may forget early, so only limits depend on it. */
  recall(key: string): string | null;
  remember(key: string, value: string, seconds: number): void;
  /** Sessions that were signed out before they ran out. */
  ended(id: string): boolean;
  end(id: string, until: number): void;
  timeZone: string;
  /** True only with the stand-in for Google on this computer. */
  demo: boolean;
}
const problem = (e: unknown) => (e instanceof SheetError ? e : new SheetError("Google Sheets couldn't be reached. Check the internet connection and try again.", true));

export function runSync<T>(work: Step<T>, send: (c: Call) => Reply): T {
  let s = work.next();
  while (!s.done) {
    let r: Reply;
    try { r = send(s.value); } catch (e) { s = work.throw(problem(e)); continue; }
    s = work.next(r);
  }
  return s.value;
}
export async function runAsync<T>(work: Step<T>, send: (c: Call) => Promise<Reply>): Promise<T> {
  let s = work.next();
  while (!s.done) {
    let r: Reply;
    try { r = await send(s.value); } catch (e) { s = work.throw(problem(e)); continue; }
    s = work.next(r);
  }
  return s.value;
}
