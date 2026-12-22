"use client";
import { ShieldAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/kit";
import { leave, notes } from "@/lib/client";

const never = () => () => {};
export default function NoAccess() {
  const email = useSyncExternalStore(never, () => notes.get("refused"), () => "");
  return (
    <div className="text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-bad-soft text-bad-ink"><ShieldAlert className="size-6" strokeWidth={1.5} aria-hidden="true" /></span>
      <h1 className="mt-4 text-xl font-semibold">You don&apos;t have access</h1>
      <p className="mt-2 text-sm break-words text-muted">{email ? <><span className="font-medium text-ink">{email}</span> isn&apos;t</> : "Your account isn't"} on the list of approved Command Center accounts. Ask your manager to add it, or use a different Google account.</p>
      <Button variant="primary" className="mt-6 w-full" onClick={() => leave("/login/")}>Use a different account</Button>
    </div>
  );
}
