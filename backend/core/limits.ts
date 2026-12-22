/** Slows down anyone sending too many requests. Counts are kept for a short time and are approximate when requests overlap. */
import { config } from "./config";
import type { Host } from "./host";
import { RuleError } from "./rules";

export class SlowDown extends RuleError { constructor() { super("Too many requests. Wait a minute and try again."); } }
/** `who` is hashed, so no email is kept with the counts. */
const slot = (h: Host, kind: string, who: string, seconds: number) => `${kind}.${h.sign(`limit.${who}`, config(h).secret).slice(0, 24)}.${Math.floor(Date.now() / 1000 / seconds)}`;
export const count = (h: Host, kind: string, who: string, seconds: number) => Number(h.recall(slot(h, kind, who, seconds))) || 0;
export const add = (h: Host, kind: string, who: string, seconds: number) => h.remember(slot(h, kind, who, seconds), String(count(h, kind, who, seconds) + 1), seconds);
export function spend(h: Host, kind: string, who: string, max: number, seconds: number) {
  if (count(h, kind, who, seconds) >= max) throw new SlowDown();
  add(h, kind, who, seconds);
}
