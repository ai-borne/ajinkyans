import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoreClient } from "@ajinkyans/core/client";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeUploadStore } from "@/screen-test/fake-upload-store";
import { withProviders } from "@/screen-test/fake-supabase";
import { DevicePhotosKeeper } from "./device-photos-keeper";
import { copy } from "@/content/copy";
import { LoginForm } from "./login-form";

let photos = fakeDevicePhotos();
const clearOldCopies = vi.fn(async () => undefined);
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));
let store = fakeUploadStore();
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));
const clearUnsentPhotos = vi.fn(async () => undefined);
vi.mock("@/lib/clear-unsent-photos", () => ({ clearUnsentPhotos: () => clearUnsentPhotos() }));
const clearDevicePhotos = vi.fn(async () => undefined);
vi.mock("@/lib/clear-device-photos", () => ({ clearDevicePhotos: () => clearDevicePhotos() }));
vi.mock("@/lib/old-copies", () => ({ clearOldCopies: () => clearOldCopies() }));

const A = "11111111-1111-4111-8111-111111111111";
const B = "33333333-3333-4333-8333-333333333333";

// The sign-in library's own news, which the test sends by hand.
function signInNews() {
  let tell: (event: string) => void = () => undefined;
  const unsubscribe = vi.fn();
  const onAuthStateChange = (listener: (event: string) => void) => {
    tell = listener;
    return { data: { subscription: { unsubscribe } } };
  };
  return { client: { auth: { onAuthStateChange } } as unknown as CoreClient, tell: (event: string) => tell(event), unsubscribe };
}

beforeEach(() => {
  photos = fakeDevicePhotos();
  store = fakeUploadStore(2);
  clearOldCopies.mockClear();
});

describe("the photographs kept on the device, on every member page", () => {
  it("open for the member who is signed in, and for the next one when the member changes", () => {
    const { Providers } = withProviders(signInNews().client);
    const page = render(<DevicePhotosKeeper memberId={A} />, { wrapper: Providers });
    page.rerender(<DevicePhotosKeeper memberId={A} />);
    page.rerender(<DevicePhotosKeeper memberId={B} />);
    expect(photos.openFor.mock.calls).toEqual([[A], [B]]);
    expect(photos.clear).not.toHaveBeenCalled();
    expect(page.container).toBeEmptyDOMElement();
  });

  it("are wiped where nobody who may see photographs is signed in, but not those still to be sent: the server may only have failed to say who it is", () => {
    const { Providers } = withProviders(signInNews().client);
    render(<DevicePhotosKeeper memberId={null} />, { wrapper: Providers });
    expect(photos.clear).toHaveBeenCalledTimes(1);
    expect(photos.openFor).not.toHaveBeenCalled();
    expect(store.clear).not.toHaveBeenCalled();
  });

  it("are wiped when the sign-in service says the session has ended, with those still to be sent, and for no other news", () => {
    const news = signInNews();
    const { Providers } = withProviders(news.client);
    const page = render(<DevicePhotosKeeper memberId={A} />, { wrapper: Providers });
    for (const event of ["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED"]) act(() => news.tell(event));
    expect(photos.clear).not.toHaveBeenCalled();
    expect(store.clear).not.toHaveBeenCalled();
    act(() => news.tell("SIGNED_OUT"));
    expect(photos.clear).toHaveBeenCalledTimes(1);
    expect(store.clear).toHaveBeenCalledTimes(1);
    page.unmount();
    expect(news.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("have the copies an older version of the app left in the browser's own cache cleared", () => {
    render(<DevicePhotosKeeper memberId={A} />, { wrapper: withProviders(null).Providers });
    expect(clearOldCopies).toHaveBeenCalledTimes(1);
  });
});

describe("the photographs kept on the device, on the home and sign-in pages, which hold the sign-in form", () => {
  it("are wiped as it opens, with those still to be sent and any older copies", () => {
    render(<LoginForm offers={[{ provider: "google", mark: null, look: "", label: copy.login.continue.google, opening: copy.login.opening.google }]} siteKey="" supabase={null} />);
    expect(clearDevicePhotos).toHaveBeenCalledTimes(1);
    expect(clearUnsentPhotos).toHaveBeenCalledTimes(1);
    expect(clearOldCopies).toHaveBeenCalledTimes(1);
  });
});
