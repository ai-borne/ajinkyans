import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { browserShareEnvironment, webShare, type ShareEnvironment } from "./native-share.ts";

// Sending a photograph itself (Sunil's decision 1 of 20 December 2026): the file goes through the device's share sheet
// with one short line and the Join link. Where the browser cannot share files, the photograph is saved instead.
const origin = "https://ajinkyans.com";
const joinUrl = `${origin}/`;
const file = new File([new Uint8Array([1, 2, 3])], "ajinkyans-photograph.webp", { type: "image/webp" });
const item = { file, text: "A photograph from the archive.", joinUrl };

function fake(over: Partial<ShareEnvironment> = {}) {
  const shared: ShareData[] = [];
  const saved: File[] = [];
  const env: ShareEnvironment = {
    origin,
    prefersSystemSheet: false,
    share: async (data) => {
      shared.push(data);
    },
    canShare: (data) => Array.isArray(data.files) && data.files.length === 1,
    save: (picture) => {
      saved.push(picture);
    },
    ...over,
  };
  return { env, shared, saved };
}

describe("sending a photograph", () => {
  it("shares the file itself with the line and the Join link, and no address into the archive", async () => {
    const { env, shared, saved } = fake();
    assert.equal(await webShare(env).sharePhoto(item), "shared");
    assert.deepEqual(shared, [{ files: [file], text: `${item.text}\n${joinUrl}` }]);
    assert.equal("url" in (shared[0] ?? {}), false);
    assert.deepEqual(saved, []);
  });

  it("uses the share sheet on a computer too, when the browser can share files", async () => {
    const { env, shared } = fake({ prefersSystemSheet: false });
    assert.equal(await webShare(env).sharePhoto(item), "shared");
    assert.equal(shared.length, 1);
  });

  it("saves the photograph where the browser cannot share files", async () => {
    for (const over of [{ share: undefined }, { canShare: undefined }, { canShare: () => false }] satisfies Partial<ShareEnvironment>[]) {
      const { env, shared, saved } = fake(over);
      assert.equal(await webShare(env).sharePhoto(item), "saved");
      assert.deepEqual(shared, []);
      assert.deepEqual(saved, [file]);
    }
  });

  it("treats closing the share sheet as cancelled, and saves instead when sharing fails any other way", async () => {
    const cancelled = fake({ share: async () => Promise.reject(new DOMException("no", "AbortError")) });
    assert.equal(await webShare(cancelled.env).sharePhoto(item), "cancelled");
    assert.deepEqual(cancelled.saved, []);
    const refused = fake({ share: async () => Promise.reject(new DOMException("no", "NotAllowedError")) });
    assert.equal(await webShare(refused.env).sharePhoto(item), "saved");
    assert.deepEqual(refused.saved, [file]);
  });

  it("refuses when the Join link is not this site's own, or there is no way to share or save", async () => {
    for (const bad of ["javascript:alert(1)", "http://evil.example/", ""]) {
      const { env, shared, saved } = fake();
      assert.equal(await webShare(env).sharePhoto({ ...item, joinUrl: bad }), "refused", bad);
      assert.deepEqual([...shared, ...saved], [], bad);
    }
    assert.equal(await webShare(fake({ share: undefined, save: undefined }).env).sharePhoto(item), "refused");
  });
});

describe("saving in the browser", () => {
  it("saves through a temporary link named for the file, and lets the file's address go afterwards", async () => {
    const events: string[] = [];
    const anchor = { href: "", download: "", rel: "", click: () => events.push(`click ${anchor.href} ${anchor.download}`) };
    const env = browserShareEnvironment({
      location: { origin },
      navigator: {},
      document: { createElement: () => anchor },
      url: { createObjectURL: () => "blob:picture", revokeObjectURL: (address) => events.push(`revoke ${address}`) },
    });
    env.save?.(file);
    assert.deepEqual(events, ["click blob:picture ajinkyans-photograph.webp"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(events, ["click blob:picture ajinkyans-photograph.webp", "revoke blob:picture"]);
    assert.equal(anchor.rel, "noopener");
  });

  it("cannot save without a document", () => {
    assert.equal(browserShareEnvironment({ location: { origin }, navigator: {} }).save, undefined);
  });
});
