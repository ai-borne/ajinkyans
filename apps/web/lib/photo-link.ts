import { PHOTO_LINK_PARAMS, isDevicePhotoVariant, photoIdPattern, photoVersion, photoVersionPattern, type PhotoLink } from "@ajinkyans/core";
import type { FeedPost } from "@ajinkyans/core/client";
import { signText, textSigned } from "./signing-key";

// The server's proof that a member may load a photograph, sent with the photograph's post. The database has just said that this
// member may see it, so for a short time its two small copies are sent without asking again. The proof names the member, the
// photograph, who added it, its version and when it runs out, and one changed letter spoils it. It does not replace the sign-in:
// the image route first checks who is asking, and a proof made for anybody else counts for nothing. The original has none, ever.
// A proof that is missing, spoiled or run out is not an error. The route then asks the database, as it always did.

/** The longest a link works. Kept short on purpose: until then a photograph that was removed can still be sent by it. */
export const PHOTO_LINK_SECONDS = 5 * 60;
// Links made in the same minute run out together, so a list read again at once brings the same addresses.
const STEP_SECONDS = 60;

const PURPOSE = "ajinkyans photograph link v1";
const WHOLE = /^[0-9]{1,12}$/;
const seconds = (milliseconds: number) => Math.floor(milliseconds / 1000);

type Signed = { memberId: string; id: string; version: string } & Pick<PhotoLink, "by" | "until">;
// Every part has a shape of its own with no "|" in it, so two different links can never read the same.
const words = ({ memberId, id, by, version, until }: Signed) => [memberId, id, by, version, until].join("|");
const wellFormed = ({ memberId, id, by, version }: Signed) =>
  [memberId, id, by].every((each) => photoIdPattern.test(each)) && photoVersionPattern.test(version);

async function linkFor(secret: string, signed: Signed): Promise<PhotoLink | null> {
  if (!wellFormed(signed)) return null;
  return { by: signed.by, until: signed.until, signature: await signText(secret, PURPOSE, words(signed)) };
}

/**
 * The posts the database just gave this member, each photograph in them with a link of its own. A photograph that cannot have one is
 * left as it is, and so is every one when there is no secret or signing fails: their pictures load all the same, only slower.
 */
export async function withPhotoLinks(secret: string | undefined, memberId: string, posts: FeedPost[], now: number): Promise<FeedPost[]> {
  if (!secret) return posts;
  const until = Math.floor(seconds(now) / STEP_SECONDS) * STEP_SECONDS + PHOTO_LINK_SECONDS;
  try {
    return await Promise.all(
      posts.map(async (post) => ({
        ...post,
        photos: await Promise.all(
          post.photos.map(async (photo) => {
            const link = await linkFor(secret, { memberId, id: photo.id, by: post.uploader_id, version: photoVersion(photo.updated_at) ?? "", until });
            return link ? { ...photo, link } : photo;
          }),
        ),
      })),
    );
  } catch {
    return posts;
  }
}

/** What an accepted link says about its photograph. */
export type LinkedPhoto = { version: string; uploaderId: string };

/** Reads the link in an image's address. Null unless this server signed it, for this member and photograph, and it still holds. */
export async function readPhotoLink(asked: {
  secret: string | undefined;
  // The member the sign-in says is asking. Never anything from the address.
  memberId: string;
  id: string;
  variant: string;
  url: string;
  now: number;
}): Promise<LinkedPhoto | null> {
  const { secret, memberId, id, variant, url, now } = asked;
  if (!secret || !isDevicePhotoVariant(variant)) return null;
  const given = new URL(url).searchParams;
  const [version, by, written, signature] = (["version", "by", "until", "signature"] as const).map((part) => {
    const values = given.getAll(PHOTO_LINK_PARAMS[part]);
    return values.length === 1 ? values[0]! : "";
  }) as [string, string, string, string];
  if (!WHOLE.test(written)) return null;
  const until = Number(written);
  const signed = { memberId, id, by, version, until };
  if (until <= seconds(now) || until > seconds(now) + PHOTO_LINK_SECONDS || !wellFormed(signed)) return null;
  return (await textSigned(secret, PURPOSE, words(signed), signature)) ? { version, uploaderId: by } : null;
}
