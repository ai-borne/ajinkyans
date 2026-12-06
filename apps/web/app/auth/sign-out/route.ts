import { createSupabaseServer } from "@/lib/http";

export async function POST(request: Request) {
  const supabase = await createSupabaseServer();
  await supabase?.auth.signOut();
  return Response.redirect(new URL("/", request.url), 303);
}
