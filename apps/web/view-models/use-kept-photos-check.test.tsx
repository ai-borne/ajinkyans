import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_PHOTOS_AGAIN_MS, KEPT_PHOTOS_QUESTION, KEPT_PHOTOS_REST_MS, photoImagePath } from "@ajinkyans/core";
import { FIRST_PICTURE_WAITS_MS } from "@/lib/first-picture";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { useKeptPhotosCheck } from "./use-kept-photos-check";

const [GONE, STAYS] = ["7d3f5a52-0c2e-4f6e-9a55-000000000001", "7d3f5a52-0c2e-4f6e-9a55-000000000002"];
let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));
const asked = vi.fn(async (_path: string, _init?: RequestInit) => Response.json({ gone: [GONE] }));

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
function picture(src: string) {
  const image = document.body.appendChild(document.createElement("img"));
  image.src = src;
  return () => act(() => void image.dispatchEvent(new Event("load")));
}
const seen = vi.spyOn(document, "visibilityState", "get");
const go = (state: "hidden" | "visible") => {
  seen.mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};

beforeEach(() => {
  vi.useFakeTimers();
  photos = fakeDevicePhotos({ ids: [GONE, STAYS] });
  asked.mockReset().mockImplementation(async () => Response.json({ gone: [GONE] }));
  vi.stubGlobal("fetch", asked);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the photographs kept on the phone, when the app opens", () => {
  it("are asked about only once a photograph is on the screen, and those that are gone are wiped", async () => {
    const [mark, photograph] = [picture("/icon.svg"), picture(photoImagePath(STAYS, "thumb", "1"))];
    renderHook(() => useKeptPhotosCheck("m1"));
    mark();
    await settle(FIRST_PICTURE_WAITS_MS - 1);
    expect(asked).not.toHaveBeenCalled();
    photograph();
    await settle(100);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(photos.forget.mock.calls).toEqual([[GONE]]);
  });

  it("are asked about after a while on a page that shows no photograph, once", async () => {
    renderHook(() => useKeptPhotosCheck("m1"));
    await settle(FIRST_PICTURE_WAITS_MS + 100);
    picture(photoImagePath(STAYS, "thumb", "1"))();
    await settle(FIRST_PICTURE_WAITS_MS);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("are not asked about for somebody who is not signed in, or once the page is left", async () => {
    renderHook(() => useKeptPhotosCheck(null));
    renderHook(() => useKeptPhotosCheck("m1")).unmount();
    await settle(FIRST_PICTURE_WAITS_MS * 2);
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("the photographs kept on the phone, when the app comes back", () => {
  const opened = async () => {
    renderHook(() => useKeptPhotosCheck("m1"));
    await settle(FIRST_PICTURE_WAITS_MS + 100);
  };

  it("are asked about again after a while, and not before", async () => {
    await opened();
    go("hidden");
    await settle(KEPT_PHOTOS_AGAIN_MS - 1000);
    expect(asked).toHaveBeenCalledTimes(1);
    go("visible");
    await settle();
    expect(asked).toHaveBeenCalledTimes(1);
    go("hidden");
    await settle(1000);
    expect(asked).toHaveBeenCalledTimes(1);
    go("visible");
    await settle();
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it("are left alone for as many minutes as they took questions, when these are many", async () => {
    const questions = KEPT_PHOTOS_AGAIN_MS / KEPT_PHOTOS_REST_MS + 5;
    photos = fakeDevicePhotos({ ids: Array.from({ length: questions * KEPT_PHOTOS_QUESTION.ids }, (_, n) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`) });
    asked.mockImplementation(async () => Response.json({ gone: [] }));
    await opened();
    expect(asked).toHaveBeenCalledTimes(questions);
    await settle(KEPT_PHOTOS_AGAIN_MS);
    go("visible");
    await settle();
    expect(asked).toHaveBeenCalledTimes(questions);
    await settle(questions * KEPT_PHOTOS_REST_MS - KEPT_PHOTOS_AGAIN_MS);
    go("visible");
    await settle();
    expect(asked).toHaveBeenCalledTimes(questions * 2);
  });

  it("are asked about at the very next return when the last answer was not clear", async () => {
    asked.mockResolvedValueOnce(new Response("", { status: 503 }) as never);
    await opened();
    expect(photos.forget).not.toHaveBeenCalled();
    go("hidden");
    go("visible");
    await settle();
    expect(photos.forget.mock.calls).toEqual([[GONE]]);
  });
});
