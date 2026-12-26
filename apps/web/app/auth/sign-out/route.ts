import { endSession } from "@/lib/end-session";
import { signedOutResponse } from "@/lib/signed-out-response";

export async function POST(request: Request) {
  await endSession("global");
  return signedOutResponse(request.url);
}
