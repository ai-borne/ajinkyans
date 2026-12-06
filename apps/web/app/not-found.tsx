import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid gap-3">
      <h1 className="text-4xl text-maroon-950">Not found</h1>
      <Link href="/" className="text-maroon-800">
        Return home
      </Link>
    </main>
  );
}
