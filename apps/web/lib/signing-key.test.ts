import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromHex, signText, textSigned, toHex } from "./signing-key.ts";

const [secret, purpose] = ["a-made-up-secret", "a test"];

describe("what the server signs", () => {
  it("is told apart by the secret, the purpose and the words, so one kind of proof is never taken for another", async () => {
    const signature = await signText(secret, purpose, "words");
    assert.match(signature, /^[0-9a-f]{64}$/);
    assert.equal(await textSigned(secret, purpose, "words", signature), true);
    for (const [other, why, text] of [["another", purpose, "words"], [secret, "another test", "words"], [secret, purpose, "word"]] as const) {
      assert.equal(await textSigned(other, why, text, signature), false);
    }
    assert.equal(await signText(secret, purpose, "words"), signature);
  });

  it("is never made or accepted without a secret, and a signature that is not one is only wrong", async () => {
    await assert.rejects(signText("", purpose, "words"));
    assert.equal(await textSigned("", purpose, "words", "0".repeat(64)), false);
    for (const odd of ["", "xyz", "0".repeat(63), "g".repeat(64), "0".repeat(66)]) assert.equal(await textSigned(secret, purpose, "words", odd), false);
  });

  it("is written in hex and read back", () => {
    assert.equal(toHex(fromHex("00ff10").buffer), "00ff10");
  });
});
