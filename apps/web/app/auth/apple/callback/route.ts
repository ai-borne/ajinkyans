import { finishAppleOff } from "@/lib/apple-off";
import { appleOffWorld } from "@/lib/apple-off-server";

// Where Apple sends a member back who is deleting their account. Signing in with Apple comes back through Supabase instead.
export async function GET(request: Request) {
  return finishAppleOff(request, await appleOffWorld(request));
}
