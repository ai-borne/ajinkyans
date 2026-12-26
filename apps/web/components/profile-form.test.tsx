import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ProfileForm } from "./profile-form";

const model = vi.hoisted(() => ({ showUsername: true, username: "Meera", error: null as string | null, busy: false, onSubmit: vi.fn((event: { preventDefault: () => void }) => event.preventDefault()) }));
vi.mock("@/view-models/use-profile-create", () => ({ useProfileCreate: () => model }));

// The first form every newcomer meets.
describe("ProfileForm screen", () => {
  it("says aloud what was wrong, because the focus stays on the button", async () => {
    const { rerender, container } = render(<ProfileForm />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    model.error = copy.profile.numberLocks;
    rerender(<ProfileForm suggestedName="Meera" />);
    expect(screen.getByRole("alert")).toHaveTextContent(copy.profile.numberLocks);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("hands the form to the view-model, and tells the phone which box is for a name", async () => {
    render(<ProfileForm />);
    expect(screen.getByRole("textbox", { name: copy.profile.username })).toHaveAttribute("autocomplete", "nickname");
    await userEvent.setup().type(screen.getByRole("textbox", { name: new RegExp(copy.profile.schoolNumber) }), "1204");
    await userEvent.setup().type(screen.getByRole("textbox", { name: new RegExp(copy.profile.passout) }), "1998{Enter}");
    expect(model.onSubmit).toHaveBeenCalledOnce();
  });
});
