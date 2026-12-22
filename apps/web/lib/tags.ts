import { DAILY_TAG_EMAIL_LIMIT, TAG_EMAIL_STATUS } from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@ajinkyans/core";
import { tagEmailCopy, tagEmailSender } from "@/content/tag-email";
import type { CloudflareEnv } from "./env";

type Candidate = {
  notification_id: string;
  to_email: string;
  school_number: string;
  photo_id: string;
};

export type TagEmailClient = Pick<SupabaseClient<Database>, "rpc">;
// The photograph just tagged, the tagger the route checked from the session, and the site the email links to.
export type TagEmailJob = { photoId: string; taggerId: string; site: string };

// Works only through the server-only client (see tag-email-service.ts): the database lists who may be emailed, leaving
// out anyone who has blocked the tagger, and this sends to exactly those and records each outcome.
export async function deliverTagEmails(client: TagEmailClient | null, env: CloudflareEnv, job: TagEmailJob) {
  if (!client) return;
  const { photoId, taggerId, site } = job;
  const { data: candidates, error } = await client.rpc("tag_email_candidates", { p_photo_id: photoId, p_tagger: taggerId });
  if (error || !candidates) return;
  const { data: sentToday } = await client.rpc("tag_emails_sent_today", { p_tagger: taggerId });
  const remaining = Math.max(0, DAILY_TAG_EMAIL_LIMIT - (sentToday ?? 0));
  const canSend = Boolean(env.RESEND_API_KEY && env.RESEND_FROM);
  const listed = candidates as Candidate[];
  const chosen = canSend ? listed.filter((candidate) => candidate.to_email).slice(0, remaining) : [];
  const sent = chosen.length > 0 && (await sendTagEmails(env, chosen, site));

  const outcome = (candidate: Candidate) => {
    if (!chosen.includes(candidate)) return TAG_EMAIL_STATUS.skipped;
    return sent ? TAG_EMAIL_STATUS.sent : TAG_EMAIL_STATUS.failed;
  };
  await Promise.all(
    listed.map((candidate) =>
      client.rpc("complete_tag_email", {
        notification_id: candidate.notification_id,
        p_tagger: taggerId,
        status: outcome(candidate),
      }),
    ),
  );
}

// One request carries every email, each to one member, so a photograph with every tag used stays within a Worker's
// subrequest limit. The service takes the whole request or refuses it, so they are all sent or all failed.
async function sendTagEmails(env: CloudflareEnv, chosen: Candidate[], site: string): Promise<boolean> {
  try {
    const response = await fetch(tagEmailSender.endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(
        chosen.map((candidate) => ({
          from: env.RESEND_FROM,
          to: candidate.to_email,
          subject: tagEmailCopy.subject(candidate.school_number),
          text: tagEmailCopy.text(candidate.school_number, `${site}/photo/${candidate.photo_id}`),
        })),
      ),
      signal: AbortSignal.timeout(tagEmailSender.timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}
