import { describe, expect, it } from "vitest";
import { issueGlanceToken } from "./glance-token";
import {
  SHARE_HASH_PATTERN,
  SHARE_TOKEN_BYTES,
  SHARE_TOKEN_PATTERN,
  deriveSubjectToken,
  hashShareToken,
  issueShareToken,
  shareHashesMatch,
  shareTokenMatches,
} from "./share-token";

// One token recipe for every family link: the whole-archive link (glance) and the per-member share links. A token is an
// HMAC of a subject under the server's secret, so the server can derive it again to show it, and only its hash is stored.
const secret = "share-test-secret";
const linkA = "00000000-0000-4000-8000-0000000010a1";
const linkB = "00000000-0000-4000-8000-0000000010a2";

function decodeToken(token: string): Uint8Array {
  const padded = token.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (token.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

describe("share link tokens", () => {
  it("are 43 URL-safe characters carrying 256 bits", async () => {
    const { token } = await issueShareToken({ secret, linkId: linkA });
    expect(token).toHaveLength(43);
    expect(token).toMatch(SHARE_TOKEN_PATTERN);
    expect(SHARE_TOKEN_BYTES).toBe(32);
    expect(decodeToken(token)).toHaveLength(SHARE_TOKEN_BYTES);
  });

  it("are derived the same way twice, so the server can show a member their link again", async () => {
    const first = await issueShareToken({ secret, linkId: linkA });
    const again = await issueShareToken({ secret, linkId: linkA });
    expect(again).toEqual(first);
  });

  it("are different for each link, and under another secret", async () => {
    const a = await issueShareToken({ secret, linkId: linkA });
    const b = await issueShareToken({ secret, linkId: linkB });
    const other = await issueShareToken({ secret: "another-secret", linkId: linkA });
    expect(new Set([a.token, b.token, other.token]).size).toBe(3);
    expect(new Set([a.hash, b.hash, other.hash]).size).toBe(3);
  });

  it("store only the hash: 64 lower-case hex characters that never contain the token", async () => {
    const issued = await issueShareToken({ secret, linkId: linkA });
    expect(Object.keys(issued).sort()).toEqual(["hash", "token"]);
    expect(issued.hash).toMatch(SHARE_HASH_PATTERN);
    expect(issued.hash).toBe(await hashShareToken(issued.token));
    expect(issued.hash.includes(issued.token)).toBe(false);
    expect(await shareTokenMatches(issued.hash, issued.token)).toBe(true);
    expect(await shareTokenMatches(issued.hash, (await issueShareToken({ secret, linkId: linkB })).token)).toBe(false);
  });

  it("never equal a glance token, even when the link id is the same as the glance link's maker", async () => {
    const share = await issueShareToken({ secret, linkId: linkA });
    const glance = await issueGlanceToken({ secret, createdBy: linkA, rotatedAt: null });
    expect(share.token).not.toBe(glance.token);
  });

  it("refuse to be made without a secret, or for anything but a link id", async () => {
    await expect(issueShareToken({ secret: "", linkId: linkA })).rejects.toThrow();
    await expect(issueShareToken({ secret, linkId: "not-a-link" })).rejects.toThrow();
    await expect(issueShareToken({ secret, linkId: `${linkA}|x` })).rejects.toThrow();
    await expect(deriveSubjectToken("", "anything")).rejects.toThrow();
  });

  it("compares hashes without stopping at the first difference", () => {
    const hash = "ab".repeat(32);
    expect(shareHashesMatch(hash, hash)).toBe(true);
    expect(shareHashesMatch(`c${hash.slice(1)}`, hash)).toBe(false);
    expect(shareHashesMatch(`${hash.slice(0, -1)}d`, hash)).toBe(false);
    expect(shareHashesMatch(hash, `${hash}e`)).toBe(false);
    expect(shareHashesMatch("", hash)).toBe(false);
  });

  it("match the patterns the routes check before any lookup", () => {
    expect(SHARE_TOKEN_PATTERN.test("a".repeat(43))).toBe(true);
    expect(SHARE_TOKEN_PATTERN.test("a".repeat(42))).toBe(false);
    expect(SHARE_TOKEN_PATTERN.test(`${"a".repeat(42)}=`)).toBe(false);
    expect(SHARE_HASH_PATTERN.test("0f".repeat(32))).toBe(true);
    expect(SHARE_HASH_PATTERN.test("0F".repeat(32))).toBe(false);
    expect(SHARE_HASH_PATTERN.test("0f".repeat(31))).toBe(false);
  });
});

describe("the glance token after the recipe moved to share-token", () => {
  // Pinned from glance-token.ts as it was before Phase 10, so a family link already sent keeps working.
  const createdBy = "00000000-0000-4000-8000-0000000000aa";
  const before = { fresh: "HzXkoLHWStMCbcHM3_quLtaDaFyN71FX-WvUZZNtzAg", rotated: "X7y-NeTcDPkfpJGZUosMMxMiAsNH07g8fpmh78dGjeA" };

  it("is exactly the token the glance link gave before", async () => {
    expect((await issueGlanceToken({ secret, createdBy, rotatedAt: null })).token).toBe(before.fresh);
    expect((await issueGlanceToken({ secret, createdBy, rotatedAt: "2026-12-09T00:00:00.000Z" })).token).toBe(before.rotated);
  });

  it("is the shared recipe over maker|rotated time", async () => {
    expect(await deriveSubjectToken(secret, `${createdBy}|`)).toBe(before.fresh);
    expect(await deriveSubjectToken(secret, `${createdBy}|2026-12-09T00:00:00.000Z`)).toBe(before.rotated);
  });
});
