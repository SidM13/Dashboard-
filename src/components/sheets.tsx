"use client";
import { CircleAlert, ExternalLink, RefreshCw } from "lucide-react";
import { useState } from "react";
import { fmtDate, fmtDateTime, isDateStr } from "@/lib/dates";
import { useStore } from "@/lib/store";
import type { SyncInfo } from "@/lib/types";
import { Button, cn, Confirm, Dialog } from "./ui/kit";

export const syncLabel = (s: SyncInfo) => (s.state === "error" ? "Sync problem" : (s.state === "demo" ? "Sample data" : "Connected") + (s.canWrite ? "" : ", read-only"));
export const reviewCount = (s: SyncInfo) => (s.issues?.length ?? 0) + (s.missingTabs?.length ? 1 : 0) + (s.outdatedTabs?.length ? 1 : 0);
export const lastSync = (s: SyncInfo) => `Last sync: ${fmtDateTime(s.lastSync)}`;
export const SyncDot = ({ sync }: { sync: SyncInfo }) => <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", { demo: "bg-muted", connected: "bg-good", error: "bg-bad" }[sync.state])} />;

export function SheetsSettings() {
  const { db: { sync }, act, syncing } = useStore();
  const [ask, setAsk] = useState<"tabs" | "ids" | null>(null);
  const [busy, setBusy] = useState(false);
  const during = async (p: Promise<boolean>) => { setBusy(true); await p; setBusy(false); };
  const off = busy || syncing, missing = sync.missingTabs ?? [], issues = sync.issues ?? [], outdated = sync.outdatedTabs ?? [];
  return (
    <section id="sheets" className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Google Sheets</h2>
          <p className="mt-1 flex items-center gap-2 text-sm"><SyncDot sync={sync} />{syncLabel(sync)}</p>
          <p className="mt-1 text-sm">{sync.url ? <a href={sync.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-ink underline underline-offset-2">{sync.title}<ExternalLink className="size-3" /></a> : <span className="font-medium">{sync.title}</span>} <span className="text-muted">• {sync.tab}</span></p>
          <p className="mt-1 text-sm text-muted">{lastSync(sync)}</p>
        </div>
        <Button variant="primary" disabled={off} onClick={() => { void act.syncNow(); }}><RefreshCw className={cn(syncing && "animate-spin")} />{syncing ? "Syncing…" : "Sync Now"}</Button>
      </div>
      <p className="mt-3 text-sm text-muted">The spreadsheet is where everything is stored. Changes made here are saved to it straight away, and changes made there appear here within a minute.</p>
      {sync.state === "error" && <p role="status" className="mt-4 flex gap-2 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad-ink"><CircleAlert className="size-4 shrink-0 translate-y-0.5" />{sync.message}</p>}

      {missing.length > 0 && <div className="mt-6 border-t pt-5">
        <h3 className="font-semibold">Approve the app&apos;s extra tabs</h3>
        <p className="mt-0.5 text-sm text-muted">Your task tabs have no place for these, so the app needs {missing.length === 1 ? "one more tab" : `${missing.length} more tabs`}. Until you approve, it only reads the spreadsheet.</p>
        <ul className="mt-3 divide-y rounded-xl border text-sm">{missing.map((t) => <li key={t.title} className="flex flex-wrap gap-x-4 px-4 py-2.5"><span className="basis-44 font-medium">{t.title}</span><span className="min-w-0 flex-1 basis-56 text-muted">{t.holds}</span></li>)}</ul>
        <Button variant="primary" className="mt-3" disabled={off} onClick={() => setAsk("tabs")}>Approve and add tabs</Button>
      </div>}

      {!missing.length && outdated.length > 0 && <div className="mt-6 border-t pt-5">
        <h3 className="font-semibold">Protect the access list and history</h3>
        <p className="mt-0.5 text-sm text-muted">Anyone who can edit the spreadsheet can currently change {outdated.join(" and ")}. This lets only the app and the spreadsheet&apos;s owner change them, and records the email behind each change.</p>
        <Button variant="primary" className="mt-3" disabled={off} onClick={() => { void during(act.approveTabs()); }}>Protect these tabs</Button>
      </div>}

      {issues.length > 0 && <div className="mt-6 border-t pt-5">
        <h3 className="font-semibold">Rows that need attention</h3>
        <p className="mt-0.5 text-sm text-muted">Correct these in the spreadsheet. They clear at the next sync.</p>
        <ul className="mt-3 max-h-72 list-disc space-y-1.5 overflow-y-auto pl-5 text-sm">{issues.map((x, i) => <li key={i} className="break-words">{x}</li>)}</ul>
        {!!sync.unnumbered && sync.canWrite && <Button className="mt-3" disabled={off} onClick={() => setAsk("ids")}>Give {sync.unnumbered === 1 ? "1 row a Task ID" : `${sync.unnumbered} rows Task IDs`}</Button>}
      </div>}

      <Confirm open={ask === "tabs"} onClose={() => setAsk(null)} title={`Add ${missing.length} ${missing.length === 1 ? "tab" : "tabs"} to this spreadsheet?`} action="Add tabs" onConfirm={() => { void during(act.approveTabs()); }}
        body={<><p className="font-medium text-ink">{sync.title}</p><p className="mt-1">Your task tabs aren&apos;t changed by this. Afterwards, edits made in the app are saved to the spreadsheet. Rows are never deleted. Only the app and the spreadsheet&apos;s owner can edit the access list and history.</p><p className="mt-2">Anyone the spreadsheet is shared with can read these tabs, so share it only with managers.</p></>} />
      <Confirm open={ask === "ids"} onClose={() => setAsk(null)} title="Add the missing Task IDs?" action="Add Task IDs" onConfirm={() => { void during(act.assignIds()); }}
        body={`A new number is written in the Task ID column of ${sync.unnumbered === 1 ? "1 row" : `${sync.unnumbered} rows`}. Nothing else in ${sync.unnumbered === 1 ? "that row" : "those rows"} changes.`} />
    </section>
  );
}

/** Shown when the spreadsheet changed while someone was editing the same detail here. Nothing is saved until they choose. */
export function ConflictDialog() {
  const { conflict: c } = useStore();
  const show = (v: string) => (isDateStr(v) ? fmtDate(v) : v);
  return (
    <Dialog open={!!c} onClose={() => c?.choose(null)} keepOpen title="Changed in both places">
      <div className="space-y-4 overflow-y-auto p-5 text-sm">
        <p className="text-muted">Someone changed <span className="font-medium text-ink">{c?.title}</span> in the spreadsheet while you were editing. Nothing has been overwritten. Choose which version to keep.</p>
        {c?.clashes.map((x) => (
          <div key={x.field}><p className="font-medium">{x.field}</p>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">{([["Yours", x.mine], ["In the sheet", x.theirs]] as const).map(([k, v]) => <p key={k} className="min-w-0 rounded-lg bg-sunken p-3 break-words whitespace-pre-line"><span className="text-muted">{k}:</span> {show(v)}</p>)}</div>
          </div>))}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-4"><Button onClick={() => c?.choose("sheet")}>Keep the sheet&apos;s</Button><Button variant="primary" onClick={() => c?.choose("mine")}>Keep mine</Button></div>
    </Dialog>
  );
}
