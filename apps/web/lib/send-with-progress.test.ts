import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { fakeClock, fakeLine } from "../screen-test/fake-line.ts";
import { SEND_STALLS_AFTER_MS, sendWithProgress, type RequestLike } from "./send-with-progress.ts";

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
  aborted = 0;
  abort() {
    this.aborted += 1;
    this.onabort?.();
  }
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
  const [line, clock] = [fakeLine(), fakeClock()];
  const promise = sendWithProgress({ url: "/api/v1/uploads", body, createRequest: () => request, connection: line.connection, timers: clock.timers, ...extra });
  return { request, body, promise, line, clock };
}

describe("a send the member puts an end to", () => {
  it("is cut off at once, so nothing more of the photograph leaves the phone", async () => {
    const stop = new AbortController();
    const { request, promise, line, clock } = start({ signal: stop.signal });
    stop.abort();
    assert.equal(request.aborted, 1);
    await assert.rejects(promise);
    assert.equal(line.watching(), 0);
    assert.deepEqual(clock.left(), []);
  });

  it("is never begun when the end came first", async () => {
    const { request, promise } = start({ signal: AbortSignal.abort() });
    await assert.rejects(promise);
    assert.equal(request.opened, null);
  });
});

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

  it("cuts off a send that has not moved for 60 seconds, whether bytes or the answer are missing", async () => {
    assert.equal(SEND_STALLS_AFTER_MS, 60_000);
    const { request, promise, clock } = start();
    const ended = assert.rejects(promise, { message: copy.upload.failed });
    for (const loaded of [250, 500, 1000]) {
      await clock.pass(59_999);
      request.upload.onprogress?.({ lengthComputable: true, loaded, total: 1000 });
    }
    assert.equal(request.aborted, 0, "a slow send that moves is left alone, however long it takes");
    await clock.pass(59_999);
    assert.equal(request.aborted, 0);
    await clock.pass(1);
    assert.equal(request.aborted, 1);
    await ended;
  });

  it("does not take the same number told again for movement", async () => {
    const { request, promise, clock } = start();
    const ended = assert.rejects(promise);
    for (let told = 0; told < 6; told += 1) {
      request.upload.onprogress?.({ lengthComputable: true, loaded: 250, total: 1000 });
      await clock.pass(10_001);
    }
    assert.equal(request.aborted, 1);
    await ended;
  });

  it("cuts a send off when the phone goes offline, so nobody waits for one that cannot arrive", async () => {
    const { request, promise, line } = start();
    const ended = assert.rejects(promise, { message: copy.upload.failed });
    line.comeBack();
    assert.equal(request.aborted, 0);
    line.goOffline();
    assert.equal(request.aborted, 1);
    await ended;
  });

  it("leaves no timer and nobody watching the line, however a send ends", async () => {
    for (const end of ["onload", "onerror", "onabort"] as const) {
      const { request, promise, line, clock } = start();
      assert.deepEqual([clock.left().length, line.watching()], [1, 1]);
      request[end]?.();
      await promise.catch(() => undefined);
      assert.deepEqual([clock.left(), line.watching()], [[], 0], end);
    }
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
