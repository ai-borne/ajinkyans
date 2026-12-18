import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "@/screen-test/axe";
import { Card } from "./card";

describe("Card screen", () => {
  it("is a raised surface with a visible border, built from role names", () => {
    render(<Card data-testid="card">Batch 1978</Card>);
    const card = screen.getByTestId("card");
    expect(card).toHaveClass("bg-surface-raised", "border-border", "text-text");
    expect(card).toHaveTextContent("Batch 1978");
  });

  it("lets a screen add its own classes", () => {
    render(<Card data-testid="card" className="p-grid-3">Batch 1978</Card>);
    expect(screen.getByTestId("card")).toHaveClass("p-grid-3");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Card>Batch 1978</Card>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
