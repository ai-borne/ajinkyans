import { workerEnv } from "@/lib/env";
import { authedClient, clientIp, createServiceClient } from "@/lib/http";
import { verifyTurnstile } from "@/lib/turnstile";
import { passUploadCheck } from "@/lib/upload-check";

// The steps are in lib/upload-check.ts. This only hands them the real services.
export async function POST(request: Request) {
  const env = workerEnv();
  return passUploadCheck(request, {
    session: () => authedClient(request),
    human: (token) =>
      verifyTurnstile({
        token,
        action: "upload",
        secret: env.TURNSTILE_SECRET ?? "",
        hostnames: env.TURNSTILE_HOSTNAMES ?? "",
        remoteIp: clientIp(request),
      }),
    startAgain: (memberId) => createServiceClient(env).rpc("upload_check_passed", { p_member: memberId }),
  });
}
