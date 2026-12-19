import { photoIdSchema } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { MEMBER_PATHS } from "./member-nav";
import { batchSharePath } from "./whatsapp-share";
import { uploadBatchPrefill } from "./upload-batch";

/** What the member is looking at when they press Share. */
export type ShareContext =
  | { kind: "photo"; photoId: string }
  | { kind: "batch"; year: number }
  | { kind: "mine" }
  | { kind: "archive" };

type Named = { label: string; note: string };

/** One thing the Share sheet offers. Each note says who can open what is shared. */
export type ShareOption =
  | ({ id: "members-link"; path: string } & Named)
  | ({ id: "family-link" } & Named)
  | ({ id: "whatsapp-batch"; year: number } & Named);

export type ShareOptionId = ShareOption["id"];

function validYear(year: number): number | null {
  return Number.isInteger(year) ? uploadBatchPrefill(String(year)) : null;
}

/** The members-only page for a context, or null when the context names no real page. Every one checks sign-in. */
function membersPath(context: ShareContext): string | null {
  switch (context.kind) {
    case "photo":
      return photoIdSchema.safeParse(context.photoId).success ? `/photo/${context.photoId}` : null;
    case "batch": {
      const year = validYear(context.year);
      return year == null ? null : batchSharePath(String(year));
    }
    case "mine":
    case "archive":
      return MEMBER_PATHS.feed;
  }
}

/**
 * The Share sheet's options for a context, in order: the members-only page, the existing whole-archive family link,
 * and on a batch, telling that batch on WhatsApp. Every member who can see these screens may share them today, so the
 * role changes nothing yet; it is here so later phases (one photograph's or one album's family link) decide in one place.
 * Nothing that changes the family link for everyone is ever offered here: that is an admin's, in Settings.
 */
export function shareTargets(context: ShareContext, _viewer: { role: string }): ShareOption[] {
  const options: ShareOption[] = [];
  const path = membersPath(context);
  if (path) options.push({ id: "members-link", path, label: copy.share.membersLink, note: copy.share.membersNote });
  options.push({ id: "family-link", label: copy.share.familyLink, note: copy.share.familyNote });
  const year = context.kind === "batch" ? validYear(context.year) : null;
  if (year != null) options.push({ id: "whatsapp-batch", year, label: copy.share.whatsappBatch, note: copy.share.whatsappNote });
  return options;
}
