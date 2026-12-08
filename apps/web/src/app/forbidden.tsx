import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">You do not have access to this page</h1>
      <p className="text-sm text-muted-foreground">Ask an organization admin to change your role.</p>
      <Link href="/" className="text-sm text-primary hover:underline">
        Go home
      </Link>
    </main>
  );
}
