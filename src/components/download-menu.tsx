"use client";
import { Download, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { buildReport, downloadReport, type Format, type ReportId } from "@/lib/reports";
import { useStore } from "@/lib/store";
import { Button, Menu, MenuItem } from "./ui/kit";

const FORMATS: [Format, string][] = [["pdf", "PDF"], ["xlsx", "Excel (.xlsx)"], ["csv", "CSV"]];

export function DownloadMenu({ type, employeeId = null, primary }: { type: ReportId; employeeId?: string | null; primary?: boolean }) {
  const { db, period, today } = useStore();
  const [busy, setBusy] = useState(false);
  async function go(f: Format) {
    setBusy(true);
    try { await downloadReport(buildReport(db, { type, period, employeeId, today }), f); toast.success("Report downloaded"); }
    catch (e) { console.error(e); toast.error("The report couldn't be created. Please try again."); }
    finally { setBusy(false); }
  }
  return <Menu trigger={<Button variant={primary ? "primary" : "outline"} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <Download />}Download</Button>}>{FORMATS.map(([f, l]) => <MenuItem key={f} onSelect={() => { void go(f); }}>{l}</MenuItem>)}</Menu>;
}
