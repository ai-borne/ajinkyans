import { createSupabaseServer } from "@/lib/http";
import { signedOutResponse } from "@/lib/signed-out-response";

export async function POST(request: Request) {
  const supabase = await createSupabaseServer();
  await supabase?.auth.signOut();
  return signedOutResponse(request.url);
}
