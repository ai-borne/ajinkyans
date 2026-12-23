import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type MemberFrame, MemberShell } from "./member-shell";

const frame = (unread: number): MemberFrame => ({ header: <header>unread {unread}</header>, tabs: <nav aria-label="tabs">tab bar</nav> });

describe("MemberShell", () => {
  it("keeps the header and tabs already on screen when a placeholder brings none, then takes the page's own", () => {
    const { rerender } = render(<MemberShell frame={frame(3)}>the Feed</MemberShell>);
    expect(screen.getByRole("banner")).toHaveTextContent("unread 3");

    rerender(<MemberShell frame={null}>a placeholder</MemberShell>);
    expect(screen.getByText("a placeholder")).toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("unread 3");
    expect(screen.getByRole("navigation", { name: "tabs" })).toBeInTheDocument();

    rerender(<MemberShell frame={frame(0)}>Settings</MemberShell>);
    expect(screen.getByRole("banner")).toHaveTextContent("unread 0");
  });
});
