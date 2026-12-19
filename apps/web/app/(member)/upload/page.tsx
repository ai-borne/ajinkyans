import { redirect } from "next/navigation";
import { uploadRedirect } from "@/lib/upload-entry";

type Query = Record<string, string | string[] | undefined>;

// The old upload address. Adding a photograph now happens in a sheet on the Me tab, so this forwards there, keeping only
// a valid batch year: never another site, and nothing else from the query. Me checks the member itself.
export default async function UploadPage({ searchParams }: { searchParams: Promise<Query> }) {
  redirect(uploadRedirect(await searchParams));
}
