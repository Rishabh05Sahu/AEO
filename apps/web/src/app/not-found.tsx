import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">It may have moved, or you may not have access to it.</p>
      <Link href="/" className="text-sm text-primary hover:underline">
        Go home
      </Link>
    </main>
  );
}
