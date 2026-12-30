import { SIGN_IN_PROVIDERS } from "@ajinkyans/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { SignIn } from "./sign-in";

const env = { SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "public-anon-key", TURNSTILE_SITE_KEY: "key", APPLE_SIGN_IN: "on" };
const execute = vi.fn();
vi.mock("./turnstile-field", async () => {
  const { useEffect } = await import("react");
  return {
    TurnstileField: function Check({ onReady }: { onReady?: (widget: { execute: () => void; reset: () => void }) => void }) {
      useEffect(() => onReady?.({ execute, reset: () => undefined }), [onReady]);
      return null;
    },
  };
});

const button = (provider: (typeof SIGN_IN_PROVIDERS)[number]) => screen.getByRole("button", { name: copy.login.continue[provider] });

afterEach(() => vi.clearAllMocks());

describe("the sign-in buttons", () => {
  it("are one for each way that is offered, in the order of the shared list", () => {
    render(<SignIn env={env} unfinished={false} />);
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(SIGN_IN_PROVIDERS.map((provider) => copy.login.continue[provider]));
  });

  it("leave Apple out when it is switched off, and Google works on", () => {
    render(<SignIn env={{ ...env, APPLE_SIGN_IN: "off" }} unfinished={false} />);
    expect(screen.queryByRole("button", { name: copy.login.continue.apple })).not.toBeInTheDocument();
    expect(button("google")).toBeEnabled();
  });

  it("are the same size, as Apple asks: only their colours differ", () => {
    render(<SignIn env={env} unfinished={false} />);
    const shape = (provider: "google" | "apple") => [...button(provider).classList].filter((name) => !name.includes(provider)).sort();
    expect(shape("apple")).toEqual(shape("google"));
    // Its own colours are really on it, on top of the shared shape.
    expect(button("apple")).toHaveClass("bg-apple", "text-on-apple", "text-lg", "touch-target");
  });

  it("say which one is opening, and neither can be pressed meanwhile", async () => {
    render(<SignIn env={env} unfinished={false} />);
    await userEvent.setup().click(button("apple"));
    expect(execute).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: copy.login.opening.apple })).toBeDisabled();
    expect(button("google")).toBeDisabled();
  });

  it("are named by their words alone, their marks being decoration, and pass the accessibility check", async () => {
    const { container } = render(<SignIn env={env} unfinished={false} />);
    for (const provider of SIGN_IN_PROVIDERS) expect(within(button(provider)).queryByRole("img")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
