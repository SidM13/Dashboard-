"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/kit";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="card mx-auto mt-16 max-w-md p-8 text-center">
      <h1 className="text-lg font-semibold">This page ran into a problem</h1>
      <p className="mt-2 mb-5 text-sm text-muted">Your saved tasks are safe. Try loading the page again.</p>
      <Button variant="primary" onClick={() => retry()}>Try again</Button>
    </div>
  );
}
