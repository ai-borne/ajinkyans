import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { askToFinishSignOut } from "@/lib/sign-out-request";
import { SignOutFinisher } from "./sign-out-finisher";

vi.mock("@/lib/sign-out-request", () => ({ askToFinishSignOut: vi.fn(async () => "finished") }));

it("has an earlier sign-out on this phone finished, and tells whoever is signed in now nothing about it", async () => {
  const { container } = render(<SignOutFinisher />);
  await act(async () => undefined);
  expect(askToFinishSignOut).toHaveBeenCalledTimes(1);
  expect(container).toBeEmptyDOMElement();
});
