import Link from "@/components/ui/link";
export default function NotFound() {
  return (
    <div className="card mx-auto mt-16 max-w-md p-8 text-center">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <Link href="/" className="mt-3 inline-block text-sm font-medium text-brand-ink underline">Go to the dashboard</Link>
    </div>
  );
}
