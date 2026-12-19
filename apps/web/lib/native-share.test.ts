import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SYSTEM_SHARE_QUERY, browserShareEnvironment, shareableUrl, webShare, type ShareEnvironment } from "./native-share.ts";

const origin = "https://ajinkyans.com";
const link = `${origin}/batch/1978`;
const item = { title: "Ajinkyans", url: link };

function fake(over: Partial<ShareEnvironment> = {}) {
  const shared: ShareData[] = [];
  const copied: string[] = [];
  const env: ShareEnvironment = {
    origin,
    prefersSystemSheet: true,
    share: async (data) => {
      shared.push(data);
    },
    writeText: async (text) => {
      copied.push(text);
    },
    ...over,
  };
  return { env, shared, copied };
}

function failWith(name: string) {
  return async () => {
    throw new DOMException("no", name);
  };
}

describe("web share", () => {
  it("opens the system share sheet on a phone that has one", async () => {
    const { env, shared, copied } = fake();
    assert.equal(await webShare(env).share(item), "shared");
    assert.deepEqual(shared, [{ title: "Ajinkyans", url: link }]);
    assert.deepEqual(copied, []);
  });

  it("copies on a desktop, even where the browser has a share sheet", async () => {
    const { env, shared, copied } = fake({ prefersSystemSheet: false });
    assert.equal(await webShare(env).share(item), "copied");
    assert.deepEqual(shared, []);
    assert.deepEqual(copied, [link]);
  });

  it("copies when there is no share sheet, or it cannot take the link", async () => {
    const none = fake({ share: undefined });
    assert.equal(await webShare(none.env).share(item), "copied");
    assert.deepEqual(none.copied, [link]);
    const refuses = fake({ canShare: () => false });
    assert.equal(await webShare(refuses.env).share(item), "copied");
    assert.deepEqual(refuses.shared, []);
  });

  it("treats closing the share sheet as cancelled, not an error, and copies nothing", async () => {
    const { env, copied } = fake({ share: failWith("AbortError") });
    assert.equal(await webShare(env).share(item), "cancelled");
    assert.deepEqual(copied, []);
  });

  it("copies instead when the share sheet is not allowed or fails", async () => {
    for (const name of ["NotAllowedError", "DataError", "TypeError"]) {
      const { env, copied } = fake({ share: failWith(name) });
      assert.equal(await webShare(env).share(item), "copied", name);
      assert.deepEqual(copied, [link], name);
    }
  });

  it("says copying is blocked when the clipboard refuses or is missing", async () => {
    const refuses = fake({ prefersSystemSheet: false, writeText: failWith("NotAllowedError") });
    assert.equal(await webShare(refuses.env).share(item), "blocked");
    assert.equal(await webShare(refuses.env).copy(link), "blocked");
    const missing = fake({ prefersSystemSheet: false, writeText: undefined });
    assert.equal(await webShare(missing.env).copy(link), "blocked");
  });

  it("copies a link on request", async () => {
    const { env, copied, shared } = fake();
    assert.equal(await webShare(env).copy(link), "copied");
    assert.deepEqual(copied, [link]);
    assert.deepEqual(shared, []);
  });

  it("only ever shares an https: address or one on the site's own origin", async () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,hi", "http://evil.example/x", "ftp://ajinkyans.com/x", "not a url", "", "https://member:secret@ajinkyans.com/x"]) {
      const { env, shared, copied } = fake();
      assert.equal(await webShare(env).share({ ...item, url: bad }), "refused", bad);
      assert.equal(await webShare(env).copy(bad), "refused", bad);
      assert.deepEqual([...shared, ...copied], [], bad);
    }
  });

  it("accepts the site's own origin while it runs on plain http on this computer", () => {
    assert.equal(shareableUrl("http://localhost:3000/archive", "http://localhost:3000"), "http://localhost:3000/archive");
    assert.equal(shareableUrl("http://localhost:4000/archive", "http://localhost:3000"), null);
    assert.equal(shareableUrl(link, origin), link);
  });
});

describe("browser share environment", () => {
  it("reads the page's origin, its share sheet, its clipboard and whether it is touch first", async () => {
    const calls: string[] = [];
    const navigator = {
      share(this: unknown, data: ShareData) {
        assert.equal(this, navigator);
        calls.push(`share ${data.url}`);
        return Promise.resolve();
      },
      canShare: () => true,
      clipboard: {
        writeText(this: unknown, text: string) {
          assert.equal(this, navigator.clipboard);
          calls.push(`copy ${text}`);
          return Promise.resolve();
        },
      },
    };
    const queries: string[] = [];
    const matchMedia = (query: string) => {
      queries.push(query);
      return { matches: true };
    };
    const env = browserShareEnvironment({ location: { origin }, navigator, matchMedia });
    assert.equal(env.origin, origin);
    assert.equal(env.prefersSystemSheet, true);
    assert.deepEqual(queries, [SYSTEM_SHARE_QUERY]);
    await env.share?.(item);
    await env.writeText?.(link);
    assert.deepEqual(calls, [`share ${link}`, `copy ${link}`]);
  });

  it("copies when the browser has no share sheet, clipboard or media query", () => {
    const env = browserShareEnvironment({ location: { origin }, navigator: {} });
    assert.equal(env.share, undefined);
    assert.equal(env.writeText, undefined);
    assert.equal(env.prefersSystemSheet, false);
  });
});
