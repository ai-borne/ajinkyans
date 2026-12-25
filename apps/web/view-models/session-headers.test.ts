import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { UploadFailure } from "../lib/upload-failure.ts";
import { sessionHeaders, uploaderHeaders } from "./session-headers.ts";

type Client = Parameters<typeof sessionHeaders>[0];
const signedIn = (id: string | null) =>
  ({ auth: { getSession: async () => ({ data: { session: id ? { access_token: `token of ${id}`, user: { id } } : null } }) } }) as unknown as Client;

describe("whose session a photograph is sent with", () => {
  it("is the session of the member who chose it", async () => {
    assert.deepEqual(await uploaderHeaders(signedIn("a"), "a"), { authorization: "Bearer token of a" });
  });

  it("is never another member's, who has signed in on the same device since: that ends the sending", async () => {
    await assert.rejects(uploaderHeaders(signedIn("b"), "a"), (error: unknown) => error instanceof UploadFailure && error.kind === "signIn" && error.message === copy.upload.signedOut);
  });

  it("is left to the server when the phone does not know, as every other call does", async () => {
    assert.equal(await uploaderHeaders(signedIn(null), "a"), undefined);
    assert.equal(await sessionHeaders(signedIn(null)), undefined);
  });
});
