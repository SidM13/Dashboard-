"use client";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Toaster } from "sonner";
import { Button } from "./ui/kit";

const subscribe = (cb: () => void) => { const o = new MutationObserver(cb); o.observe(document.documentElement, { attributeFilter: ["data-theme"] }); return () => o.disconnect(); };
const useTheme = () => useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme ?? "light", () => "light");

export const Toasts = () => <Toaster position="bottom-center" theme={useTheme() as "light" | "dark"} richColors closeButton />;

export function ThemeToggle() {
  const dark = useTheme() === "dark";
  return <Button variant="ghost" size="icon" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => { const t = dark ? "light" : "dark"; document.documentElement.dataset.theme = t; localStorage.setItem("nex3-theme", t); }}>{dark ? <Sun className="size-5!" strokeWidth={1.5} /> : <Moon className="size-5!" strokeWidth={1.5} />}</Button>;
}
