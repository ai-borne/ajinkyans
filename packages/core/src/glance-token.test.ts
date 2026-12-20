import { describe, expect, it } from "vitest";
import { glanceHashesMatch, glanceTokenMatches, issueGlanceToken } from "./glance-token";

const secret = "glance-test-secret";
const createdBy = "00000000-0000-4000-8000-0000000000aa";

function decodeToken(token: string): Uint8Array {
  const padded = token.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (token.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

describe("glance token", () => {
  it("issues a 32-byte token and stores only the hash", async () => {
    const issued = await issueGlanceToken({ secret, createdBy, rotatedAt: null });
    expect(decodeToken(issued.token)).toHaveLength(32);
    expect(Object.keys(issued.record).sort()).toEqual(["createdBy", "hash", "rotatedAt"]);
    expect(issued.record).toEqual({ hash: expect.any(String), createdBy, rotatedAt: null });
    expect(issued.record.hash).not.toBe(issued.token);
    expect(JSON.stringify(issued.record).includes(issued.token)).toBe(false);
    expect(await glanceTokenMatches(issued.record.hash, issued.token)).toBe(true);
  });

  it("compares hashes without stopping at the first difference", () => {
    const hash = "ab".repeat(32);
    expect(glanceHashesMatch(hash, hash)).toBe(true);
    expect(glanceHashesMatch(`c${hash.slice(1)}`, hash)).toBe(false);
    expect(glanceHashesMatch(`${hash.slice(0, -1)}d`, hash)).toBe(false);
    expect(glanceHashesMatch(hash, `${hash}e`)).toBe(false);
    expect(glanceHashesMatch("", hash)).toBe(false);
  });
});
