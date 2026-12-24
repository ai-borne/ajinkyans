import { describe, expect, it } from "vitest";
import { MAX_PHOTOS_PER_POST } from "./constants";
import { uploadPostSchema } from "./schemas";

const postKey = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const read = (position: unknown, key: unknown = postKey) => uploadPostSchema.safeParse({ postKey: key, position });

describe("which post an uploaded photograph says it is in", () => {
  it("is a key the phone made, and a place no further than a post goes", () => {
    expect(read("0").data).toEqual({ postKey, position: 0 });
    expect(read(String(MAX_PHOTOS_PER_POST - 1)).success).toBe(true);
    expect(read(String(MAX_PHOTOS_PER_POST)).success).toBe(false);
  });

  it("is refused for anything else", () => {
    for (const position of ["-1", "1.5", "", " 1", "1e1", "100", null, 3]) expect(read(position).success).toBe(false);
    for (const key of ["", "abc", null, `${postKey}'`]) expect(read("0", key).success).toBe(false);
  });
});
