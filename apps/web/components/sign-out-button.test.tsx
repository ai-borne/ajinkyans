import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_OUT_WAITS_MS, withinSignOutWait } from "@/lib/sign-out-wait";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { held } from "@/screen-test/fake-supabase";
import { SignOutButton } from "./sign-out-button";

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const submit = vi.fn();

beforeEach(() => {
  photos = fakeDevicePhotos();
  submit.mockReset();
  vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(submit);
});
afterEach(() => vi.useRealTimers());

const press = () => fireEvent.click(screen.getByRole("button", { name: "Out" }));

describe("signing out", () => {
  it("is a plain form that posts to the sign-out route, so it works before the script does", () => {
    render(<SignOutButton label="Out" />);
    const form = screen.getByRole("button", { name: "Out" }).closest("form");
    expect(form).toHaveAttribute("action", "/auth/sign-out");
    expect(form).toHaveAttribute("method", "post");
  });

  it("wipes the photographs kept on the device first, and signs out only once they are gone", async () => {
    const wiping = held<undefined>();
    photos.clearOnSignOut.mockReturnValue(wiping.promise);
    render(<SignOutButton label="Out" />);
    press();
    press();
    await act(async () => undefined);
    expect(photos.clearOnSignOut).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
    await act(async () => wiping.release(undefined));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("signs out all the same when the device will not answer; the home page wipes again", async () => {
    vi.useFakeTimers();
    photos.clearOnSignOut.mockReturnValue(withinSignOutWait(new Promise(() => undefined)));
    render(<SignOutButton label="Out" />);
    press();
    await act(() => vi.advanceTimersByTimeAsync(SIGN_OUT_WAITS_MS - 1));
    expect(submit).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("can be pressed again if leaving the page failed", async () => {
    render(<SignOutButton label="Out" />);
    press();
    await act(async () => undefined);
    press();
    await act(async () => undefined);
    expect(submit).toHaveBeenCalledTimes(2);
  });
});
