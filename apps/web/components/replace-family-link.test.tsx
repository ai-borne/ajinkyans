import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ReplaceFamilyLink } from "./replace-family-link";

// The admin's control in Settings, with the real view-model and the browser's clipboard. Only the server is stood in for;
// the route itself checks again that the member is an admin.
const fresh = `${window.location.origin}/g/new-token`;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: fresh }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

describe("Replace family link", () => {
  it("explains what replacing does, with a button named from the content file", () => {
    render(<ReplaceFamilyLink />);
    expect(screen.getByText(copy.glance.replaceNote)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.glance.rotate })).toHaveClass("min-h-11");
  });

  it("asks the admins' route for a new link, copies it and says so", async () => {
    const user = userEvent.setup();
    render(<ReplaceFamilyLink />);
    await user.click(screen.getByRole("button", { name: copy.glance.rotate }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(copy.glance.replaced));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/glance/rotate", expect.objectContaining({ method: "POST" }));
    expect(await navigator.clipboard.readText()).toBe(fresh);
  });

  it("shows the server's sentence when it refuses", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "Not allowed" }), { status: 403 }));
    const user = userEvent.setup();
    render(<ReplaceFamilyLink />);
    await user.click(screen.getByRole("button", { name: copy.glance.rotate }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Not allowed"));
  });

  it("passes the accessibility check", async () => {
    const { container } = render(<ReplaceFamilyLink />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
