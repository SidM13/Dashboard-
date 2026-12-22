"use client";
import { useEffect, useState } from "react";
import { loadActivity } from "@/lib/client";
import { fmtDate, fmtDateTime, isDateStr } from "@/lib/dates";
import type { Activity } from "@/lib/types";
import { Button, Empty } from "./ui/kit";

const show = (v: string) => (isDateStr(v) ? fmtDate(v) : v || "—");

export function ActivityLog({ employeeId }: { employeeId: string }) {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    loadActivity(employeeId).then((a) => { if (current) { setItems(a); setError(""); } }, (e: Error) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [employeeId, attempt]);
  if (error) return <Empty title="The activity log couldn't load"><p>{error}</p><Button size="sm" className="mt-3" onClick={() => setAttempt(attempt + 1)}>Try again</Button></Empty>;
  if (!items) return <p role="status" className="py-6 text-sm text-muted">Loading activity…</p>;
  return <><ActivityList items={items} />{items.length === 500 && <p className="py-3 text-sm text-muted">Showing the latest 500 changes.</p>}</>;
}

function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return <Empty title="No activity yet">Changes to tasks will be listed here with who made them and when.</Empty>;
  return (
    <ol className="divide-y">
      {items.map((a) => (
        <li key={a.id} className="py-3 text-sm">
          <div className="flex flex-wrap justify-between gap-x-4">
            <p><span className="font-medium">{a.action}</span> <span className="text-muted">by {a.actorName}{a.actorEmail && ` (${a.actorEmail})`}</span></p>
            <time dateTime={a.at} className="text-xs text-muted">{fmtDateTime(a.at)}</time>
          </div>
          <p className="mt-0.5 break-words text-muted">{a.subject}</p>
          {a.changes.map((c, i) => (
            <p key={i} className="mt-1 break-words">{c.field === "Comment" ? `“${c.to}”` : <><span className="text-muted">{c.field}:</span> {show(c.from)} → <span className="font-medium">{show(c.to)}</span></>}</p>
          ))}
        </li>
      ))}
    </ol>
  );
}
