import { Mark } from "@/components/bits";
/** Always in the Obsidian theme, whichever theme the dashboard uses. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className="flex min-h-dvh flex-col bg-bg bg-[radial-gradient(60rem_36rem_at_50%_-8%,rgb(25_91_211/.32),transparent)] text-ink">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="mb-7 flex items-center justify-center gap-3"><Mark /><span className="text-xl font-semibold tracking-tight">NEX3 AI • Command Center</span></div>
        <div className="card p-6 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
