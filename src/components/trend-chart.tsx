"use client";
import { useEffect, useRef, useState } from "react";
import { MONTHS } from "@/lib/dates";
import type { Stats } from "@/lib/domain";

/** Monthly completion as one line. Months with no recorded tasks are left as gaps, never drawn as 0%. */
export function TrendChart({ months, label }: { months: Stats[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const H = 230, L = 42, R = 26, T = 22, B = 28;
  const x = (i: number) => L + (i * (w - L - R)) / 11;
  const y = (v: number) => T + (1 - v / 100) * (H - T - B);
  const pts = months.map((m, i) => ({ i, v: m.rate }));
  let d = "";
  pts.forEach((p, i) => { if (p.v !== null) d += `${i && pts[i - 1].v !== null ? "L" : "M"}${x(i)} ${y(p.v)}`; });
  const last = pts.filter((p) => p.v !== null).at(-1);
  // Falling into the last point: the line comes from above, so the label goes below it.
  const before = last && last.i > 0 ? pts[last.i - 1].v : null;
  const below = !!last && before !== null && before > last.v! && last.v! > 15;
  const h = hover === null ? null : months[hover];
  return (
    <div>
      <div ref={box} className="relative">
        <svg width={w} height={H} role="img" aria-label={label} className="block max-w-full" onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(11, Math.round((e.clientX - r.left - L) / ((w - L - R) / 11))))); }}>
          {[0, 50, 100].map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{v}%</text></g>)}
          {MONTHS.map((m, i) => (w > 460 || i % 2 === 0) && <text key={m} x={x(i)} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">{m.slice(0, 3)}</text>)}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--field)" />}
          <path d={d} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {pts.map((p) => p.v !== null && <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={hover === p.i ? 6 : 4.5} fill="var(--brand)" stroke="var(--solid)" strokeWidth="2" />)}
          {last && <text x={x(last.i)} y={y(last.v!) + (below ? 21 : -11)} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--ink)">{last.v}%</text>}
        </svg>
        {h && hover !== null && <div className="pointer-events-none absolute top-6 z-10 w-36 rounded-lg border bg-solid px-3 py-2 text-xs shadow-xl" style={{ left: Math.max(0, Math.min(w - 144, x(hover) + (x(hover) > w / 2 ? -156 : 12))) }}>
          <p className="font-semibold">{MONTHS[hover]}</p><p className="text-muted">{h.total ? `${h.rate}% · ${h.completed} of ${h.total} done` : "No tasks recorded"}</p>
        </div>}
      </div>
      <details className="mt-2 text-sm"><summary className="w-fit text-muted hover:text-ink">View as a table</summary>
        <table className="mt-2 w-full max-w-md"><thead><tr><th className="th">Month</th><th className="th">Assigned</th><th className="th">Completed</th><th className="th">Completion</th></tr></thead>
          <tbody>{months.map((m, i) => <tr key={i} className="border-t"><td className="px-3 py-1.5">{MONTHS[i]}</td><td className="px-3 tabular-nums">{m.total}</td><td className="px-3 tabular-nums">{m.completed}</td><td className="px-3">{m.rate === null ? "No tasks" : `${m.rate}%`}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

export function Spark({ rates }: { rates: (number | null)[] }) {
  const x = (i: number) => 5 + i * 8, y = (v: number) => 24 - (v / 100) * 20;
  let d = "";
  rates.forEach((v, i) => { if (v !== null) d += `${i && rates[i - 1] !== null ? "L" : "M"}${x(i)} ${y(v)}`; });
  const last = rates.findLastIndex((v) => v !== null);
  return <svg width="98" height="28" aria-hidden="true"><path d={d} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />{last >= 0 && <circle cx={x(last)} cy={y(rates[last]!)} r="3" fill="var(--brand)" />}</svg>;
}
