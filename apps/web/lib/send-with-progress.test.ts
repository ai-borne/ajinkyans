import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { sendWithProgress, type RequestLike } from "./send-with-progress.ts";

class FakeRequest implements RequestLike {
  upload: RequestLike["upload"] = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = "";
  opened: { method: string; url: string } | null = null;
  headers: Record<string, string> = {};
  body: unknown = null;
  open(method: string, url: string) {
    this.opened = { method, url };
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: FormData) {
    this.body = body;
  }
}

function start(extra: Partial<Parameters<typeof sendWithProgress>[0]> = {}) {
  const request = new FakeRequest();
  const body = new FormData();
  const promise = sendWithProgress({ url: "/api/v1/uploads", body, createRequest: () => request, ...extra });
  return { request, body, promise };
}

describe("send with progress", () => {
  it("posts the form to the given path with the given headers, and sets no content type of its own", async () => {
    const { request, body, promise } = start({ headers: { authorization: "Bearer member-token" } });
    assert.deepEqual(request.opened, { method: "POST", url: "/api/v1/uploads" });
    assert.equal(request.headers.authorization, "Bearer member-token");
    assert.equal(Object.keys(request.headers).some((name) => name.toLowerCase() === "content-type"), false);
    assert.equal(request.body, body);
    request.status = 200;
    request.responseText = "{}";
    request.onload?.();
    await promise;
  });

  it("reports the bytes sent as they go, never more than the total", async () => {
    const seen: [number, number][] = [];
    const { request, promise } = start({ onProgress: (loaded, total) => seen.push([loaded, total]) });
    request.upload.onprogress?.({ lengthComputable: true, loaded: 250, total: 1000 });
    request.upload.onprogress?.({ lengthComputable: true, loaded: 5000, total: 1000 });
    request.upload.onprogress?.({ lengthComputable: false, loaded: 10, total: 0 });
    request.status = 200;
    request.onload?.();
    await promise;
    assert.deepEqual(seen, [
      [250, 1000],
      [1000, 1000],
    ]);
  });

  it("hands back the status and the parsed answer", async () => {
    const ok = start();
    ok.request.status = 200;
    ok.request.responseText = JSON.stringify({ id: "abc", moderation: "clear" });
    ok.request.onload?.();
    assert.deepEqual(await ok.promise, { ok: true, status: 200, payload: { id: "abc", moderation: "clear" } });

    const refused = start();
    refused.request.status = 403;
    refused.request.responseText = JSON.stringify({ error: "No" });
    refused.request.onload?.();
    assert.deepEqual(await refused.promise, { ok: false, status: 403, payload: { error: "No" } });
  });

  it("gives a null answer when the reply is not JSON, instead of throwing", async () => {
    const { request, promise } = start();
    request.status = 502;
    request.responseText = "<html>Bad gateway</html>";
    request.onload?.();
    assert.deepEqual(await promise, { ok: false, status: 502, payload: null });
  });

  it("fails with the one upload failure sentence when the network drops or the send is stopped", async () => {
    const dropped = start();
    dropped.request.onerror?.();
    await assert.rejects(dropped.promise, { message: copy.upload.failed });
    const stopped = start();
    stopped.request.onabort?.();
    await assert.rejects(stopped.promise, { message: copy.upload.failed });
  });

  it("only sends to a path on this site, never to another address", async () => {
    for (const url of ["https://evil.example/api", "//evil.example/api", "javascript:alert(1)", "api/v1/uploads", ""]) {
      let created = false;
      const attempt = sendWithProgress({
        url,
        body: new FormData(),
        createRequest: () => {
          created = true;
          return new FakeRequest();
        },
      });
      await assert.rejects(attempt, /same site/, url);
      assert.equal(created, false, url);
    }
  });

  it("keeps secrets and logging out of the sender", () => {
    const source = readFileSync(join(import.meta.dirname, "send-with-progress.ts"), "utf8");
    assert.doesNotMatch(source, /console\.|localStorage|sessionStorage|document\.cookie|withCredentials/);
  });
});
