import { DEVICE_PHOTO_BY, DEVICE_PHOTO_FOR } from "@ajinkyans/core";
import { devicePhotosContract } from "../screen-test/device-photos-contract.ts";
import { fakeDevice, startWorker } from "../screen-test/fake-device.ts";
import { webDevicePhotos } from "./device-photos-web.ts";

// The website's version, with the real public/sw.js doing the keeping. What is the website's alone (its caches, its messages to the
// worker) is in device-photos-web.test.ts.
devicePhotosContract("the website's, with its service worker", () => {
  const device = fakeDevice();
  const server = { member: "", uploader: "" };
  const gone = new Set<string>();
  const worker = startWorker(
    device,
    (address) => [...gone].some((id) => address.includes(id)) ? new Response(null, { status: 404 }) : new Response("picture", { headers: { "content-type": "image/jpeg", [DEVICE_PHOTO_FOR]: server.member, [DEVICE_PHOTO_BY]: server.uploader || server.member } }),
  );
  const load = async (address: string) => {
    const { answer, finished } = worker.load(address, { destination: "", mode: "cors" });
    const response = (await answer)!;
    // With no store open the worker waits a while for one. That while is over at once here.
    setImmediate(worker.timeUp);
    await finished();
    return response;
  };
  return {
    server,
    start: () => webDevicePhotos({ caches: device.caches, locks: device.locks, settings: device.settings, announce: () => void worker.run("message", { data: worker.read("PHOTOS_OPENED") }), load, now: () => worker.clock.now }),
    remove: (photoId) => void gone.add(photoId),
    refuse: () => {
      const refused = () => Promise.reject(new Error("refused"));
      Object.assign(device.caches, { open: refused, keys: refused, match: refused, has: refused, delete: refused });
    },
    hang: () => {
      device.locks.request = () => new Promise(() => undefined);
    },
  };
});
