import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEVICE_PHOTO_FOR, devicePhotoName, photoImagePath } from "@ajinkyans/core";
import { fakeDevice, startWorker, type Network } from "../screen-test/fake-device.ts";
import { DEVICE_PHOTO_CACHES } from "./device-photo-stores.ts";

// What the real public/sw.js does when the server says that a photograph is not there. What it keeps is in service-worker-photos.test.ts.

const MEMBER = "11111111-1111-4111-8111-111111111111";
const id = (number: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(number).padStart(12, "0")}`;
const address = (number = 1, variant: "thumb" | "display" = "thumb", version = "1") => photoImagePath(id(number), variant, version);
const name = (number = 1, variant: "thumb" | "display" = "thumb") => devicePhotoName({ variant, id: id(number), version: "1" });
const marked = () => new Response("picture", { headers: { "content-type": "image/jpeg", [DEVICE_PHOTO_FOR]: MEMBER } });
async function ready(network: Network) {
  const device = fakeDevice();
  await device.caches.open(DEVICE_PHOTO_CACHES + MEMBER);
  return startWorker(device, network);
}
const kept = (worker: ReturnType<typeof startWorker>) => worker.device.names(DEVICE_PHOTO_CACHES);

describe("a photograph that is not there any more", () => {
  it("goes from the device in every size and version when the server says so, and no other goes with it", async () => {
    let gone = false;
    const worker = await ready(() => (gone ? new Response(null, { status: 404 }) : marked()));
    for (const variant of ["thumb", "display"] as const) for (const number of [1, 2]) await worker.see(address(number, variant));
    gone = true;
    const answer = await worker.see(address(1, "display", "2"));
    assert.equal(answer?.status, 404);
    assert.deepEqual(kept(worker), [name(2, "thumb"), name(2, "display")]);
  });

  it("stays when the server only failed", async () => {
    let status = 200;
    const worker = await ready(() => (status === 200 ? marked() : new Response(null, { status })));
    await worker.see(address());
    for (status of [403, 429, 500, 503]) await worker.see(address(1, "display"));
    assert.deepEqual(kept(worker), [name()]);
  });
});
