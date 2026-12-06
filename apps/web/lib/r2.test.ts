import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CloudflareEnv } from "./env.ts";
import { photoObjectKeys, remoteR2Configured } from "./r2.ts";

function env(partial: Partial<CloudflareEnv>): CloudflareEnv {
  return partial as CloudflareEnv;
}

describe("photo storage", () => {
  it("stores a display and a master object for each photograph", () => {
    assert.deepEqual(photoObjectKeys("abc"), {
      display: "photos/abc/display.webp",
      master: "photos/abc/master.webp",
    });
  });

  it("uses the remote bucket only when every R2 credential is set", () => {
    assert.equal(
      remoteR2Configured(
        env({
          R2_ACCOUNT_ID: "account",
          R2_ACCESS_KEY_ID: "key",
          R2_SECRET_ACCESS_KEY: "secret",
          R2_BUCKET_NAME: "ajinkyans-photos",
        }),
      ),
      true,
    );
    assert.equal(remoteR2Configured(env({ R2_ACCOUNT_ID: "account", R2_BUCKET_NAME: "ajinkyans-photos" })), false);
  });
});
