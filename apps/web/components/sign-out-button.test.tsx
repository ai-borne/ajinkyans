import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_OUT_PATH, SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";
import { copy } from "@/content/copy";
import { withinSignOutWait } from "@/lib/sign-out-wait";
import { NOTHING_SENDING, uploadStatus } from "@/lib/upload-status";
import { axe } from "@/screen-test/axe";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { held } from "@/screen-test/fake-supabase";
import { fakeUploadDoor } from "@/screen-test/fake-upload-door";
import { fakeUploadStore } from "@/screen-test/fake-upload-store";
import { SignOutButton } from "./sign-out-button";

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));
let store = fakeUploadStore();
vi.mock("@/lib/upload-store", async (original) => ({ ...(await original<object>()), uploadStore: () => store }));

const submit = vi.fn();

beforeEach(() => {
  photos = fakeDevicePhotos();
  store = fakeUploadStore();
  uploadStatus.tell(NOTHING_SENDING);
  window.history.replaceState(null, "");
  submit.mockReset();
  vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(submit);
});
afterEach(() => vi.useRealTimers());

// By its place, not its name, which changes once it is pressed.
const button = () => document.querySelector<HTMLButtonElement>(`form[action="${SIGN_OUT_PATH}"] button`)!;
const press = () => fireEvent.click(button());

describe("signing out", () => {
  it("is a plain form that posts to the sign-out route, so it works before the script does", () => {
    render(<SignOutButton label="Out" />);
    const form = screen.getByRole("button", { name: "Out" }).closest("form");
    expect(form).toHaveAttribute("action", SIGN_OUT_PATH);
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
    expect(store.clearOnSignOut).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
    await act(async () => wiping.release(undefined));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("signs out all the same when the device will not answer; the home page wipes again", async () => {
    vi.useFakeTimers();
    photos.clearOnSignOut.mockReturnValue(withinSignOutWait(new Promise<undefined>(() => undefined), undefined));
    render(<SignOutButton label="Out" />);
    press();
    await act(() => vi.advanceTimersByTimeAsync(SIGN_OUT_WAITS.device - 1));
    expect(submit).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("says so the moment it is pressed, and goes on saying it until the page is left", async () => {
    render(<SignOutButton label="Out" />);
    expect(button()).toHaveTextContent(/^Out$/);
    press();
    expect(button()).toHaveTextContent(copy.signingOut);
    await act(async () => undefined);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(button()).toHaveTextContent(copy.signingOut);
  });

  describe("while our own server does not answer", () => {
    beforeEach(() => void vi.useFakeTimers());
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const unanswered = () => screen.queryByRole("alert");

    it("asks once, however often it is pressed, and then says that the member may still be signed in", async () => {
      const { container } = render(<SignOutButton label="Out" />);
      press();
      await wait(SIGN_OUT_WAITS.answer - 1);
      press();
      await wait(0);
      expect(submit).toHaveBeenCalledTimes(1);
      expect(unanswered()).toBeNull();
      expect(button()).toHaveTextContent(copy.signingOut);
      await wait(1);
      expect(unanswered()).toHaveTextContent(copy.signOutUnanswered);
      expect(button()).toHaveTextContent(/^Out$/);
      vi.useRealTimers();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("can then be pressed again, and says so afresh", async () => {
      render(<SignOutButton label="Out" />);
      press();
      await wait(SIGN_OUT_WAITS.answer);
      press();
      await wait(0);
      expect(submit).toHaveBeenCalledTimes(2);
      expect(photos.clearOnSignOut).toHaveBeenCalledTimes(2);
      expect(unanswered()).toBeNull();
      expect(button()).toHaveTextContent(copy.signingOut);
      await wait(SIGN_OUT_WAITS.answer);
      expect(unanswered()).toHaveTextContent(copy.signOutUnanswered);
    });

    it("says nothing more once the page is gone", async () => {
      const { unmount } = render(<SignOutButton label="Out" />);
      press();
      await wait(0);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("signing out with photographs that are not sent yet", () => {
  const words = copy.leaving;
  const sheet = () => screen.findByRole("dialog", { name: words.title });

  async function pressWith(unsent: number) {
    store = fakeUploadStore(unsent);
    const { door, Door } = fakeUploadDoor();
    const view = render(<SignOutButton label="Out" />, { wrapper: Door });
    press();
    return { door, view, dialog: await sheet() };
  }

  it("says how many there are first, and neither signs out nor removes anything", async () => {
    const { door, dialog } = await pressWith(2);
    expect(within(dialog).getByText(copy.status.notSent(2))).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
    expect(store.clearOnSignOut).not.toHaveBeenCalled();
    expect(photos.clearOnSignOut).not.toHaveBeenCalled();
    expect(door.stop).not.toHaveBeenCalled();
  });

  it("does not say it is signing out while it asks", async () => {
    await pressWith(2);
    expect(button()).toHaveTextContent(/^Out$/);
  });

  it("counts those this page is sending, though the device keeps none", async () => {
    uploadStatus.tell({ ...NOTHING_SENDING, unsent: 2, total: 4, stopped: 1 });
    const { dialog } = await pressWith(0);
    expect(within(dialog).getByText(copy.status.notSent(3))).toBeInTheDocument();
  });

  it("goes back to the page when the member waits, with everything as it was", async () => {
    const { door, dialog } = await pressWith(2);
    fireEvent.click(within(dialog).getByRole("button", { name: words.wait }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(submit).not.toHaveBeenCalled();
    expect(door.stop).not.toHaveBeenCalled();
    expect(store.state.unsent).toBe(2);
    press();
    expect(await sheet()).toBeInTheDocument();
  });

  it("ends the sending, removes them and only then signs out, once, when the member says so", async () => {
    const { door, dialog } = await pressWith(1);
    const removing = held<undefined>();
    store.clearOnSignOut.mockReturnValue(removing.promise);
    const leave = within(dialog).getByRole("button", { name: words.remove });
    fireEvent.click(leave);
    fireEvent.click(leave);
    expect(leave).toHaveTextContent(copy.signingOut);
    await act(async () => undefined);
    expect(door.stop).toHaveBeenCalledTimes(1);
    expect(store.clearOnSignOut).toHaveBeenCalledTimes(1);
    expect(photos.clearOnSignOut).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
    await act(async () => removing.release(undefined));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("says in the same sheet that there was no answer, where the member can press again", async () => {
    const { dialog } = await pressWith(1);
    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole("button", { name: words.remove }));
    await act(() => vi.advanceTimersByTimeAsync(SIGN_OUT_WAITS.answer));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(copy.signOutUnanswered);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: words.remove }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("counts them down as they are sent, and closes by itself when all of them are", async () => {
    const { dialog } = await pressWith(2);
    store.state.unsent = 1;
    act(() => uploadStatus.tell({ ...NOTHING_SENDING, unsent: 1, total: 2 }));
    expect(await within(dialog).findByText(copy.status.notSent(1))).toBeInTheDocument();
    store.state.unsent = 0;
    act(() => uploadStatus.tell(NOTHING_SENDING));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(submit).not.toHaveBeenCalled();
  });

  it("passes the accessibility check", async () => {
    const { view } = await pressWith(2);
    expect(await axe(view.container)).toHaveNoViolations();
  });
});
