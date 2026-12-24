import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PHOTO_LINK_PARAMS, photoImagePath, photoVersion, type PhotoImageVariant } from "@ajinkyans/core";
import type { FeedPost, PostPhoto } from "@ajinkyans/core/client";
import { PHOTO_LINK_SECONDS, readPhotoLink, withPhotoLinks } from "./photo-link.ts";

const secret = "a-made-up-secret-for-tests-only-0123456789";
const memberId = "11111111-1111-4111-8111-111111111111";
const stranger = "33333333-3333-4333-8333-333333333333";
const uploaderId = "22222222-2222-4222-8222-222222222222";
const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const otherId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const version = photoVersion(updatedAt)!;
const now = Date.parse("2026-12-24T09:02:00Z");
const MINUTE = 60_000;

const photo = (over: Partial<PostPhoto> = {}) => ({ id, updated_at: updatedAt, ...over }) as PostPhoto;
const post = (photos: PostPhoto[], uploader = uploaderId) => ({ id: "a post", uploader_id: uploader, photos }) as FeedPost;
const linkOf = async (over: Partial<PostPhoto> = {}, at = now, member = memberId, uploader = uploaderId) => (await withPhotoLinks(secret, member, [post([photo(over)], uploader)], at))[0]!.photos[0]!.link;
const address = async (variant: PhotoImageVariant = "thumb", at = now) => new URL(photoImagePath(id, variant, version, await linkOf({}, at)), "https://example.test");

type Asked = Partial<Parameters<typeof readPhotoLink>[0]>;
const read = (url: URL, over: Asked = {}) => readPhotoLink({ secret, memberId, id, variant: "thumb", url: url.href, now, ...over });

describe("a photograph's link", () => {
  it("is accepted for the member it was signed for, for both small copies, and says the version and who added it", async () => {
    for (const variant of ["thumb", "display"] as const) {
      assert.deepEqual(await read(await address(variant), { variant }), { version, uploaderId });
    }
  });

  it("never opens the original, even with a proof written into its address by hand", async () => {
    const url = await address("thumb");
    assert.equal(await read(new URL(url.href.replace("/thumb", "/master")), { variant: "master" }), null);
    for (const variant of ["original", "", "THUMB", "constructor"]) assert.equal(await read(url, { variant }), null, variant);
  });

  it("opens nothing for another member, or for nobody", async () => {
    for (const member of [stranger, "", uploaderId]) assert.equal(await read(await address(), { memberId: member }), null);
  });

  it("opens nothing once any part of it is changed", async () => {
    const url = await address();
    const changes: Record<string, string> = {
      v: String(Number(version) + 1),
      [PHOTO_LINK_PARAMS.by]: stranger,
      [PHOTO_LINK_PARAMS.until]: String(Number(url.searchParams.get(PHOTO_LINK_PARAMS.until)) + 1),
      [PHOTO_LINK_PARAMS.signature]: url.searchParams.get(PHOTO_LINK_PARAMS.signature)!.replace(/^./, (first) => (first === "0" ? "1" : "0")),
    };
    for (const [name, value] of Object.entries(changes)) {
      const changed = new URL(url);
      changed.searchParams.set(name, value);
      assert.equal(await read(changed), null, name);
      const without = new URL(url);
      without.searchParams.delete(name);
      assert.equal(await read(without), null, `without ${name}`);
      const twice = new URL(url);
      twice.searchParams.append(name, url.searchParams.get(name)!);
      assert.equal(await read(twice), null, `${name} said twice`);
    }
    assert.equal(await read(url, { id: otherId }), null);
  });

  it("opens nothing when any part is not written as the server writes it", async () => {
    const url = await address();
    for (const [name, value] of [["v", "1e3"], ["until", "soon"], ["until", "-1"], ["until", "9".repeat(40)], ["by", "someone"], ["sig", ""], ["sig", "zz".repeat(32)], ["sig", "a".repeat(5000)]] as const) {
      const odd = new URL(url);
      odd.searchParams.set(name, value);
      assert.equal(await read(odd), null, `${name}=${value.slice(0, 10)}`);
    }
  });

  it("runs out after a quarter of an hour at the most, and lasts at least ten minutes", async () => {
    assert.equal(PHOTO_LINK_SECONDS, 15 * 60);
    for (const signedAt of [now, now + MINUTE, now + 2.99 * MINUTE, now + 3 * MINUTE, now + 4.5 * MINUTE]) {
      const url = await address("thumb", signedAt);
      assert.ok(await read(url, { now: signedAt }));
      assert.ok(await read(url, { now: signedAt + 10 * MINUTE - 1 }));
      assert.equal(await read(url, { now: signedAt + 15 * MINUTE }), null);
    }
  });

  it("is refused when it claims to last longer than the server ever gives, so a stolen clock buys nothing", async () => {
    assert.equal(await read(await address("thumb", now + 30 * MINUTE)), null);
  });

  it("is the same for a few minutes, so a list read again does not change its addresses", async () => {
    assert.deepEqual(await linkOf({}, now), await linkOf({}, now + 2 * MINUTE));
    assert.notDeepEqual(await linkOf({}, now), await linkOf({}, now + 5 * MINUTE));
  });

  it("is useless under any other secret, and nothing is signed or accepted without one", async () => {
    const url = await address();
    for (const other of [`${secret}x`, "", undefined]) assert.equal(await read(url, { secret: other }), null);
    for (const none of ["", undefined]) assert.deepEqual(await withPhotoLinks(none, memberId, [post([photo()])], now), [post([photo()])]);
  });
});

describe("the photographs of a page of posts", () => {
  it("each get a link of their own, and are otherwise as they were", async () => {
    const photos = [photo(), photo({ id: otherId, held: true })];
    const [signed] = await withPhotoLinks(secret, memberId, [post(photos)], now);
    assert.deepEqual({ ...signed, photos: signed!.photos.map(({ link, ...rest }) => (assert.ok(link), rest)) }, post(photos));
    assert.notEqual(signed!.photos[0]!.link!.signature, signed!.photos[1]!.link!.signature);
  });

  it("go without a link when the photograph has no version or nobody is known to have added it", async () => {
    for (const over of [{ updated_at: null }, { updated_at: "yesterday" }, { id: "not-an-id" }]) assert.equal(await linkOf(over), undefined);
    assert.equal(await linkOf({}, now, memberId, ""), undefined);
  });

  it("carry nothing that tells who the link is for", async () => {
    const written = JSON.stringify(await linkOf());
    assert.ok(!written.includes(memberId) && !written.includes(secret));
  });
});
