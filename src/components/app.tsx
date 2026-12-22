"use client";
import { Archive, Bell, CalendarCheck, ChartNoAxesColumn, Check, ChevronDown, FileText, LayoutDashboard, LogOut, Menu as MenuIcon, RefreshCw, Settings as Cog, Sheet, Users, X } from "lucide-react";
import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SITE } from "@/lib/client";
import { fmtDateTime } from "@/lib/dates";
import { notificationsFor } from "@/lib/domain";
import { StoreProvider, useStore, type FailedProps } from "@/lib/store";
import { Avatar, Mark } from "./bits";
import { EmployeeModal } from "./employee-modal";
import { ConflictDialog, lastSync, reviewCount, SyncDot, syncLabel } from "./sheets";
import { TaskDialog } from "./task-form";
import { ThemeToggle } from "./theme";
import { Button, cn, Empty, Menu, MenuItem, MenuLabel, MenuLine } from "./ui/kit";
import { UIProvider, useUI } from "./ui-state";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tasks", label: "Monthly Tasks", icon: CalendarCheck },
  { href: "/progress", label: "Employee Progress", icon: ChartNoAxesColumn },
  { href: "/employees", label: "Employee Management", icon: Users, admin: true },
  { href: "/archive", label: "Historical Archive", icon: Archive, admin: true },
  { href: "/reports", label: "Reports", icon: FileText, admin: true },
  { href: "/settings", label: "Settings", icon: Cog, admin: true },
];

/** Puts the demo's sample data back as it was. */
async function startAgain() { if (process.env.NEXT_PUBLIC_DEMO === "yes") { (await import("@/demo/backend")).startAgain(); location.reload(); } }

export function App({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider loading={<Loading />} failed={Failed}>
      <UIProvider><Shell>{children}</Shell><EmployeeModal /><TaskDialog /><ConflictDialog /></UIProvider>
    </StoreProvider>
  );
}

function Loading() {
  return (
    <div role="status" className="min-h-dvh">
      <span className="sr-only">Loading your dashboard</span>
      <div className="flex h-[72px] items-center gap-3 border-b bg-surface px-6"><Mark /><span className="text-lg font-semibold">NEX3 AI</span></div>
      <div className="mx-auto grid max-w-6xl animate-pulse gap-5 p-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className={cn("card h-64", i === 0 && "h-32 lg:col-span-2", i === 1 && "h-32")} />)}
      </div>
    </div>
  );
}

function Failed({ error, retry, signOut }: FailedProps) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <Mark className="mx-auto" /><h1 className="mt-4 text-lg font-semibold">The dashboard couldn&apos;t load</h1>
        <p className="mt-2 text-sm text-muted">{error}</p>
        <div className="mt-5 flex justify-center gap-2"><Button onClick={signOut}>Sign out</Button><Button variant="primary" onClick={retry}>Try again</Button></div>
      </div>
    </main>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname().replace(/(.)\/$/, "$1");
  const { isAdmin, db, offline } = useStore();
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = () => { setDrawer(false); setTimeout(() => document.getElementById("open-nav")?.focus(), 0); };
  const page = NAV.find((n) => n.href === path);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <header inert={drawer} className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-solid px-3 sm:h-[72px] sm:gap-3 sm:px-6">
        <Button variant="ghost" size="icon" className="lg:hidden" id="open-nav" aria-label="Open navigation" onClick={() => setDrawer(true)}><MenuIcon className="size-5!" /></Button>
        <Link href="/" className="flex min-w-0 items-center gap-3"><Mark className="h-7 sm:h-8" /><span className="truncate font-semibold tracking-tight sm:text-xl">NEX3 AI <span className="hidden sm:inline">• Command Center</span></span></Link>
        <div className="ml-auto flex items-center gap-1 sm:gap-2"><ThemeToggle /><Bells /><Profile /></div>
      </header>
      <div className="flex flex-1">
        <aside className="sticky top-[72px] hidden h-[calc(100dvh-72px)] w-64 shrink-0 border-r bg-solid lg:block"><Side path={path} /></aside>
        {drawer && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation" onKeyDown={(e) => e.key === "Escape" && closeDrawer()}>
            <button aria-label="Close navigation" tabIndex={-1} className="absolute inset-0 bg-black/50" onClick={closeDrawer} />
            <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r bg-solid">
              <Button autoFocus variant="outline" size="icon" aria-label="Close navigation" className="absolute top-3 right-3 z-10" onClick={closeDrawer}><X /></Button>
              <Side path={path} onGo={() => setDrawer(false)} />
            </div>
          </div>
        )}
        <main id="main" inert={drawer} tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1440px]">
            {db.sync.state === "demo" && <p className="mb-4 rounded-xl border bg-brand-soft px-4 py-2.5 text-sm"><strong className="font-semibold">Demonstration data.</strong> These people and tasks are fictional, and nothing here reaches {SITE.demo ? <>a real spreadsheet. Your changes stay in this browser. <button className="font-medium text-brand-ink underline underline-offset-2" onClick={() => { void startAgain(); }}>Start over</button></> : "your spreadsheet."}</p>}
            {offline && <p role="status" className="mb-4 rounded-xl border bg-warn-soft px-4 py-2.5 text-sm text-warn-ink">Connection lost. You may be seeing older information; it will refresh by itself.</p>}
            {page?.admin && !isAdmin ? <div className="card"><Empty title="This page is for managers"><Link className="font-medium text-brand-ink underline" href="/">Go to your dashboard</Link></Empty></div> : children}
          </div>
        </main>
      </div>
    </div>
  );
}

function Side({ path, onGo }: { path: string; onGo?: () => void }) {
  const { isAdmin, db: { sync }, act, syncing } = useStore();
  const review = reviewCount(sync);
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <Mountains />
      <nav aria-label="Main" className="flex-1 space-y-1 py-4 pr-3">
        {NAV.filter((n) => isAdmin || !n.admin).map(({ href, label, icon: Icon }) => {
          const on = path === href;
          return <Link key={href} href={href} onClick={onGo} aria-current={on ? "page" : undefined} className={cn("flex h-11 items-center gap-3 rounded-r-xl border-l-4 border-transparent pl-5 text-[15px]", on ? "border-accent bg-brand-soft font-medium" : "hover:bg-sunken")}><Icon className={cn("size-5 text-muted", on && "text-brand-ink")} strokeWidth={1.5} />{label}</Link>;
        })}
      </nav>
      <div className="border-t p-4 text-sm">
        <p className="flex items-center gap-2 font-medium"><Sheet className="size-5 text-muted" strokeWidth={1.5} />Google Sheets</p>
        <p className="mt-1.5 flex items-center gap-2 text-muted"><SyncDot sync={sync} />{syncLabel(sync)}</p><p className="mt-0.5 text-muted">{lastSync(sync)}</p>
        {isAdmin && review > 0 && <Link href="/settings#sheets" onClick={onGo} className="mt-1.5 block font-medium text-brand-ink underline underline-offset-2">{review} {review === 1 ? "item needs" : "items need"} your review</Link>}
        {isAdmin && <Button size="sm" className="mt-3 w-full" disabled={syncing} onClick={() => { void act.syncNow(); }}><RefreshCw className={cn(syncing && "animate-spin")} />{syncing ? "Syncing…" : "Sync Now"}</Button>}
      </div>
    </div>
  );
}

const Mountains = () => (
  <svg viewBox="0 0 256 130" preserveAspectRatio="xMidYMax slice" className="h-32 w-full shrink-0" aria-hidden="true">
    <rect width="256" height="130" className="fill-[#dce9f7] dark:fill-[#0e1730]" />
    <path d="M0 92 38 66 66 82 104 48 150 84 196 58 256 90V130H0z" className="fill-[#b5cde8] dark:fill-[#182748]" />
    <path d="M28 112 92 52 112 66 136 26 172 70 188 60 238 112z" className="fill-[#7fa6d2] dark:fill-[#274475]" />
    <path d="M136 26 172 70 160 66 150 78 140 60 128 72 118 57zM92 52l18 16-10 0-8 9-8-8-9 1z" className="fill-white dark:fill-[#a9c4ee]" />
    <path d="M0 106 48 90 104 112 164 94 256 112V130H0z" className="fill-[#4c79ad] dark:fill-[#1a3059]" />
    <path d="M0 120 70 108 150 122 256 110V130H0z" className="fill-[#2d5688] dark:fill-[#101f3d]" />
  </svg>
);

function Bells() {
  const { db, viewer, today, act } = useStore();
  const { openEmployee } = useUI();
  const all = notificationsFor(db, viewer, today);
  const unread = all.filter((n) => !n.read);
  return (
    <Menu trigger={<Button variant="ghost" size="icon" className="relative" aria-label={`Notifications, ${unread.length} unread`}><Bell className="size-5!" strokeWidth={1.5} />{unread.length > 0 && <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#c9363b] px-1 text-[10px] font-semibold text-white">{unread.length}</span>}</Button>}>
      <div className="w-[min(20rem,85vw)]">
        <MenuLabel>Notifications</MenuLabel>
        {all.slice(0, 15).map((n) => (
          <MenuItem key={n.id} className="items-start" onSelect={() => {
            act.markRead([n.id]);
            const task = db.tasks.find((t) => t.id === n.taskId);
            if (task) openEmployee(task.assigneeId, { task });
          }}>
            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", !n.read && "bg-brand")} />
            <span className="min-w-0"><span className="block font-medium">{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</span><span className="line-clamp-2 text-muted">{n.body}</span><span className="text-xs text-muted">{fmtDateTime(n.at)}</span></span>
          </MenuItem>
        ))}
        {!all.length && <Empty title="You're all caught up" />}
        {unread.length > 0 && <><MenuLine /><MenuItem onSelect={() => { act.markRead(unread.map((n) => n.id)); }}><Check />Mark all as read</MenuItem></>}
      </div>
    </Menu>
  );
}

function Profile() {
  const { viewer, isAdmin, signOut } = useStore();
  const { openEmployee } = useUI();
  return (
    <Menu trigger={
      <button className="relative flex items-center gap-2.5 rounded-xl p-1 hover:bg-sunken sm:pr-2">
        <Avatar e={viewer} className="size-9 text-sm sm:size-10" />
        <span className="text-left leading-tight max-md:sr-only"><span className="block text-sm font-semibold">{viewer.name}</span><span className="text-xs text-muted">{isAdmin ? "Manager" : "Employee"}</span></span>
        <span className="sr-only">profile menu</span><ChevronDown className="hidden size-4 text-muted sm:block" />
      </button>}>
      <MenuLabel>{viewer.email}</MenuLabel>
      <MenuItem onSelect={() => openEmployee(viewer.id)}><CalendarCheck />My tasks</MenuItem>
      <MenuLine />
      <MenuItem onSelect={signOut}><LogOut />Sign out</MenuItem>
    </Menu>
  );
}
