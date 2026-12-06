import Link from "next/link";
import { copy } from "@/content/copy";

export default function NotFound() {
  return (
    <main className="grid gap-3">
      <h1 className="text-4xl text-maroon-950">{copy.notFound}</h1>
      <Link href="/" className="text-maroon-800">
        {copy.returnHome}
      </Link>
    </main>
  );
}
