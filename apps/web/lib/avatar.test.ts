import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { avatar, avatarInitials } from "./avatar.ts";
import { PLACEHOLDER_TONES } from "./photo-placeholder.ts";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

describe("avatar initials", () => {
  it("takes the first letter of the first and the last word, in capitals", () => {
    assert.equal(avatarInitials("Ravi Patil"), "RP");
    assert.equal(avatarInitials("ravi patil"), "RP");
    assert.equal(avatarInitials("Ravi Kumar Patil"), "RP");
    assert.equal(avatarInitials("  Ravi   Patil  "), "RP");
  });

  it("gives one letter for one word", () => {
    assert.equal(avatarInitials("Ravi"), "R");
    assert.equal(avatarInitials("r"), "R");
  });

  it("keeps a letter outside A to Z whole", () => {
    assert.equal(avatarInitials("Élise Ñuñez"), "ÉÑ");
  });

  it("gives the fallback from the content file for an empty or blank name", () => {
    assert.equal(avatarInitials(""), copy.nav.avatarFallback);
    assert.equal(avatarInitials("   "), copy.nav.avatarFallback);
    assert.ok(copy.nav.avatarFallback.length > 0);
  });
});

describe("avatar", () => {
  it("gives the same placeholder tone for the same id, every time", () => {
    assert.equal(avatar({ id, username: "Ravi Patil" }).tone, avatar({ id, username: "Someone Else" }).tone);
  });

  it("always picks one of the placeholder tokens", () => {
    for (let index = 0; index < 50; index += 1) {
      const tone = avatar({ id: `${index}-${id}`, username: "A" }).tone;
      assert.ok((PLACEHOLDER_TONES as readonly string[]).includes(tone), tone);
    }
  });

  it("reads only the id and the username: never an email, a picture or anything else", () => {
    const member = { id, username: "Ravi Patil" };
    const guarded = new Proxy(member, {
      get(target, key) {
        if (key !== "id" && key !== "username") throw new Error(`avatar read ${String(key)}`);
        return target[key as keyof typeof target];
      },
    });
    assert.deepEqual(avatar(guarded), { initials: "RP", tone: avatar(member).tone });
    const source = readFileSync(join(import.meta.dirname, "avatar.ts"), "utf8");
    assert.doesNotMatch(source, /email|avatar_url|picture|https?:/i);
  });
});
