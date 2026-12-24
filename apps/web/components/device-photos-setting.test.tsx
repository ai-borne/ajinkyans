import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_PHOTO_DAYS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { DevicePhotosSetting } from "./device-photos-setting";

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const words = copy.settings.devicePhotos;
const memberId = "11111111-1111-4111-8111-111111111111";
const MB = 1024 * 1024;

const open = () => act(async () => render(<DevicePhotosSetting memberId={memberId} />));
const theSwitch = () => screen.getByRole("switch", { name: words.keep });
const remove = () => screen.getByRole("button", { name: words.remove });

beforeEach(() => {
  photos = fakeDevicePhotos({ kept: { photographs: 1234, bytes: 42 * MB } });
});

describe("Photos on this device, in Settings", () => {
  it("says what is kept and for how long, with the photographs, the space used, a switch that is on and a remove button", async () => {
    await open();
    expect(screen.getByText(words.lede(DEVICE_PHOTO_DAYS))).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(words.used(1234, 42));
    expect(theSwitch()).toBeChecked();
    expect(remove()).toBeEnabled();
  });

  it("switched off, keeps nothing more, removes what is there and says so; switched on, opens for this member again", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(theSwitch());
    expect(photos.turnOff).toHaveBeenCalledTimes(1);
    expect(theSwitch()).not.toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent(words.none);
    expect(remove()).toBeDisabled();
    await user.click(theSwitch());
    expect(photos.turnOn).toHaveBeenCalledWith(memberId);
    expect(theSwitch()).toBeChecked();
  });

  it("removes them all on request, and goes on keeping new ones", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(remove());
    expect(photos.clear).toHaveBeenCalledTimes(1);
    expect(photos.openFor).toHaveBeenCalledWith(memberId);
    expect(photos.clear.mock.invocationCallOrder[0]).toBeLessThan(photos.openFor.mock.invocationCallOrder[0]!);
    expect(screen.getByRole("status")).toHaveTextContent(words.none);
    expect(theSwitch()).toBeChecked();
  });

  it("says so if the browser would not remove them, instead of claiming they are gone", async () => {
    photos.clear.mockResolvedValue(undefined);
    await open();
    await userEvent.setup().click(remove());
    expect(screen.getByRole("status")).toHaveTextContent(words.used(1234, 42));
  });

  it("is honest about a few small ones: less than a megabyte, never none", async () => {
    photos = fakeDevicePhotos({ kept: { photographs: 1, bytes: 1000 } });
    await open();
    expect(screen.getByRole("status")).toHaveTextContent(words.used(1, 0));
    expect(words.used(1, 0)).toMatch(/^1 photograph, less than 1 MB$/);
  });

  it("offers no switch it cannot honour in a browser that cannot keep photographs", async () => {
    photos = fakeDevicePhotos({ supported: false, on: false });
    await open();
    expect(screen.getByRole("status")).toHaveTextContent(words.unsupported);
    expect(theSwitch()).toBeDisabled();
    expect(remove()).toBeDisabled();
  });

  it("has its line of words, its switch and its button in the server's own HTML, so nothing moves when the count arrives", () => {
    const html = renderToString(<DevicePhotosSetting memberId={memberId} />);
    for (const each of [words.checking, words.keep, words.remove]) expect(html).toContain(each);
    expect(photos.used).not.toHaveBeenCalled();
  });

  it("passes the accessibility check", async () => {
    const { container } = await open();
    expect(await axe(container)).toHaveNoViolations();
  });
});
