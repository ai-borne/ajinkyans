import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { TurnstileApi } from "./bot-check.ts";
import { webHumanCheck } from "./human-check-web.ts";

// The website's version of the one check that a person is there (lib/human-check.ts), over a made-up Cloudflare.
function madeUp() {
  const done: string[] = [];
  let given: Parameters<TurnstileApi["render"]>[1] | undefined;
  const api: TurnstileApi = {
    render: (_place, options) => {
      given = options;
      return "widget";
    },
    execute: (id) => done.push(`execute ${id}`),
    reset: (id) => done.push(`reset ${id}`),
    remove: (id) => done.push(`remove ${id}`),
  };
  return { api, done, given: () => given! };
}
const place = {} as HTMLElement;

describe("the check that a person is there, on the website", () => {
  it("is drawn for one purpose, hands over what proves it, and an empty answer when there is none", async () => {
    const { api, done, given } = madeUp();
    const proofs: string[] = [];
    const check = await webHumanCheck(async () => api).load();
    const widget = check.draw(place, { siteKey: "key", action: "upload", onToken: (token) => proofs.push(token) });
    assert.deepEqual([given().sitekey, given().action, given().execution], ["key", "upload", "render"]);
    assert.ok(!("appearance" in given()), "Cloudflare's own default");
    given().callback("proof");
    given()["expired-callback"]();
    given()["error-callback"]();
    assert.deepEqual(proofs, ["proof", "", ""]);
    widget.execute();
    widget.reset();
    widget.remove();
    assert.deepEqual(done, ["execute widget", "reset widget", "remove widget"]);
  });

  it("says so when it cannot be had", async () => {
    await assert.rejects(webHumanCheck(() => Promise.reject(new Error("offline"))).load());
  });

  it("is known to the app by its interface alone, so an Android or iPhone app replaces one file", () => {
    const root = join(import.meta.dirname, "..");
    const own = ["lib/human-check.ts", "lib/human-check-web.ts", "lib/bot-check.ts"];
    const users = ["app", "components", "lib", "view-models"]
      .flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: "utf8" }).map((file) => join(folder, file)))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !own.includes(file))
      .filter((file) => /human-check-web|loadBotCheck|TurnstileApi|window\.turnstile/.test(readFileSync(join(root, file), "utf8")));
    assert.deepEqual(users, []);
  });
});
