import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { type MemberFrame, MemberShell } from "./member-shell";

const frame = async (unread: number): Promise<MemberFrame> => ({ header: <header>unread {unread}</header>, tabs: <nav aria-label="tabs">tab bar</nav> });

describe("MemberShell", () => {
  it("keeps the header and tabs already on screen when a placeholder brings none, then takes the page's own", async () => {
    const shell = (now: Promise<MemberFrame> | null, children: ReactNode) => <MemberShell frame={now}>{children}</MemberShell>;
    const [first, last] = [frame(3), frame(0)];
    const { rerender } = await act(async () => render(shell(first, "the Feed")));
    expect(screen.getByRole("banner")).toHaveTextContent("unread 3");

    await act(async () => rerender(shell(null, "a placeholder")));
    expect(screen.getByText("a placeholder")).toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("unread 3");
    expect(screen.getByRole("navigation", { name: "tabs" })).toBeInTheDocument();

    await act(async () => rerender(shell(last, "Settings")));
    expect(screen.getByRole("banner")).toHaveTextContent("unread 0");
  });
});
