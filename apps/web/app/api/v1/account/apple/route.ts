import { startAppleOff } from "@/lib/apple-off";
import { appleOffWorld } from "@/lib/apple-off-server";

// The signed-in member's own Apple sign-in is to be switched off before their account is deleted. Answers with Apple's address.
export async function POST(request: Request) {
  return startAppleOff(await appleOffWorld(request));
}
