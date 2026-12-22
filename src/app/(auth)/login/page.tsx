"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ask, leave, notes, Refused, refused, session, SITE } from "@/lib/client";

interface GoogleId { initialize(o: { client_id: string; callback: (r: { credential?: string }) => void; auto_select: boolean }): void; renderButton(el: HTMLElement, o: Record<string, string | number>): void; disableAutoSelect(): void }
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }
const missing = SITE.demo ? [] : [!SITE.api && "NEXT_PUBLIC_API_URL is blank", !SITE.clientId && "NEXT_PUBLIC_GOOGLE_CLIENT_ID is blank"].filter((x) => x !== false);
const home = () => { notes.set("ended", ""); leave("/"); };
const never = () => () => {};
/** The address on a Google sign-in, only to show which account was refused. The backend does the checking. */
const emailOf = (credential = "") => { try { return String((JSON.parse(atob(credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { email?: string }).email ?? ""); } catch { return ""; } };

export default function Login() {
  const [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), place = useRef<HTMLDivElement>(null), [samples, setSamples] = useState<{ name: string; title: string; email: string; access: string }[]>([]);
  const ended = useSyncExternalStore(never, () => notes.get("ended"), () => "");
  const arrive = useCallback(async ({ credential }: { credential?: string }) => {
    setBusy(true); setProblem("");
    try { session.set((await ask("signIn", credential)).session); home(); }
    catch (e) {
      if (e instanceof Refused && e.code === "no-access") { refused(emailOf(credential)); return; }
      setProblem(e instanceof Error ? e.message : "Something went wrong. Please try again."); setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (session.get()) { home(); return; }
    if (missing.length) return;
    if (process.env.NEXT_PUBLIC_DEMO === "yes") { void import("@/demo/backend").then((d) => setSamples(d.people())); return; }
    const ready = () => {
      const id = window.google?.accounts.id, el = place.current;
      if (!id || !el) return;
      id.initialize({ client_id: SITE.clientId, callback: (r) => { void arrive(r); }, auto_select: false });
      el.replaceChildren();
      id.renderButton(el, { type: "standard", theme: "filled_blue", size: "large", text: "signin_with", width: Math.min(400, el.clientWidth) });
    };
    // Google's own button. The person signs in on Google's page, so their password never reaches this site.
    const s = Object.assign(document.createElement("script"), { src: `${SITE.standIn || "https://accounts.google.com"}/gsi/client`, async: true, onload: ready, onerror: () => setProblem("Google's sign-in couldn't load. Check your connection or ad blocker, then reload the page.") });
    document.head.append(s);
    return () => s.remove();
  }, [arrive]);

  const enter = async (email: string) => { if (process.env.NEXT_PUBLIC_DEMO === "yes") await arrive({ credential: (await import("@/demo/backend")).credentialFor(email) }); };

  if (missing.length) return <><h1 className="text-xl font-semibold">Setup isn&apos;t finished</h1><p className="mt-2 text-sm text-muted">Fill in these settings, then build the site again. The README has the steps.</p><ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{missing.map((m) => <li key={m} className="break-words">{m}</li>)}</ul></>;
  return (
    <div>
      <h1 className="text-xl font-semibold">{SITE.demo ? "Try the demo" : "Sign in"}</h1>
      <p className="mt-1.5 text-sm text-muted">{SITE.demo ? "Everyone and everything here is made up. Choose who to look around as." : "Use your approved NEX3 Google account."}</p>
      <div className="mt-6 space-y-4">
        {problem ? <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad-ink">{problem}</p> : ended && !busy && <p role="status" className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn-ink">Your session has ended. Sign in again.</p>}
        {busy && <p role="status" className="text-sm text-muted">Signing you in…</p>}
        {SITE.demo && !busy && <ul className="-mx-3 space-y-1">{samples.map((p) => <li key={p.email}><button type="button" onClick={() => { void enter(p.email); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-sunken"><span><span className="block font-medium">{p.name}</span><span className="block text-sm text-muted">{p.title}</span></span><span className="text-sm text-muted">{p.access}</span></button></li>)}</ul>}
        {/* Google draws its button on a light page, which would show as a white box here. */}
        <div ref={place} hidden={busy} style={SITE.standIn ? undefined : { colorScheme: "light" }} className={SITE.demo ? undefined : "min-h-11"} />
      </div>
      <p className="mt-6 border-t pt-4 text-xs text-muted">{SITE.demo ? "No account needed. Your changes stay in this browser." : SITE.standIn ? "Sample data, saved only on this computer." : "Your password stays with Google. On a shared computer, sign out when you finish."}</p>
    </div>
  );
}
