import { DAILY_TAG_EMAIL_LIMIT } from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@ajinkyans/core";
import type { CloudflareEnv } from "./env";

type Candidate = {
  notification_id: string;
  to_email: string;
  school_number: string;
  photo_id: string;
};

export async function deliverTagEmails(
  client: SupabaseClient<Database>,
  env: CloudflareEnv,
  photoId: string,
  site: string,
) {
  const { data: candidates, error } = await client.rpc("tag_email_candidates", { p_photo_id: photoId });
  if (error || !candidates) return;
  const { data: sentToday } = await client.rpc("tag_emails_sent_today");
  let remaining = DAILY_TAG_EMAIL_LIMIT - (sentToday ?? 0);
  const canSend = Boolean(env.RESEND_API_KEY && env.RESEND_FROM);

  for (const candidate of candidates as Candidate[]) {
    if (!canSend || remaining <= 0 || !candidate.to_email) {
      await client.rpc("complete_tag_email", { notification_id: candidate.notification_id, status: "skipped" });
      continue;
    }
    const sent = await sendTagEmail(env, candidate, site);
    await client.rpc("complete_tag_email", {
      notification_id: candidate.notification_id,
      status: sent ? "sent" : "failed",
    });
    if (sent) remaining -= 1;
  }
}

async function sendTagEmail(env: CloudflareEnv, candidate: Candidate, site: string): Promise<boolean> {
  const link = `${site}/photo/${candidate.photo_id}`;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: env.RESEND_FROM,
        to: candidate.to_email,
        subject: `School No. ${candidate.school_number} was tagged on Ajinkyans`,
        text: `A batchmate tagged School No. ${candidate.school_number} in a photograph on Ajinkyans.\n\nSign in to view it: ${link}\n\nThe photograph is not attached.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
