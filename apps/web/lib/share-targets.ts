import { SHARE_LINK_HOURS, photoIdSchema } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { PhotoToSend } from "./photo-file";
import { MEMBER_PATHS } from "./member-nav";
import { batchSharePath } from "./whatsapp-share";
import { uploadBatchPrefill } from "./upload-batch";

/** What the member is looking at when they press Share. */
export type ShareContext =
  | ({ kind: "photo" } & PhotoToSend)
  | { kind: "batch"; year: number }
  | { kind: "mine" }
  | { kind: "archive" };

type Named = { label: string; note: string };

/** One thing the Share sheet offers. Each note says who can open what is shared. */
export type ShareOption =
  | ({ id: "send-photo"; photo: PhotoToSend } & Named)
  | ({ id: "members-link"; path: string } & Named)
  | ({ id: "family-link"; year: number } & Named)
  | ({ id: "whatsapp-batch"; year: number } & Named);

export type ShareOptionId = ShareOption["id"];

function validYear(year: number): number | null {
  return Number.isInteger(year) ? uploadBatchPrefill(String(year)) : null;
}

function validPhoto(photoId: string): string | null {
  return photoIdSchema.safeParse(photoId).success ? photoId : null;
}

/** The members-only page for a context, or null when the context names no real page. Every one checks sign-in. */
function membersPath(context: ShareContext): string | null {
  switch (context.kind) {
    case "photo":
      return validPhoto(context.photoId) ? `/photo/${context.photoId}` : null;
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
 * The Share sheet's options for a context, in order (Sunil's decisions of 20 December 2026). A photograph: send the
 * photograph itself, then its members page; no link opens it to anyone else. A batch: its members page, its family link
 * (72 hours, made by the server for that batch only) and telling the batch on WhatsApp. The Feed and Me: the members
 * page only, as there is no whole-archive or own-photographs family link. Every role gets the same; the server decides.
 */
export function shareTargets(context: ShareContext, _viewer: { role: string }): ShareOption[] {
  const options: ShareOption[] = [];
  if (context.kind === "photo" && validPhoto(context.photoId)) {
    const photo = { photoId: context.photoId, updatedAt: context.updatedAt };
    options.push({ id: "send-photo", photo, label: copy.share.sendPhoto, note: copy.share.sendPhotoNote });
  }
  const path = membersPath(context);
  if (path) options.push({ id: "members-link", path, label: copy.share.membersLink, note: copy.share.membersNote });
  const year = context.kind === "batch" ? validYear(context.year) : null;
  if (year != null) {
    options.push({ id: "family-link", year, label: copy.share.familyLink, note: copy.share.familyNote(SHARE_LINK_HOURS) });
    options.push({ id: "whatsapp-batch", year, label: copy.share.whatsappBatch, note: copy.share.whatsappNote });
  }
  return options;
}
