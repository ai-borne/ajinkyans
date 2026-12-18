import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "./axe";

describe("axe helper", () => {
  it("fails a screen with an unlabelled button and an image with no alt text", async () => {
    const { container } = render(
      <div>
        <button type="button" />
        <img src="/x.png" />
      </div>,
    );
    const results = await axe(container);
    expect(results.violations.map((violation) => violation.id).sort()).toEqual(["button-name", "image-alt"]);
    expect(results).not.toHaveNoViolations();
  });

  it("passes a labelled button and an image with alt text", async () => {
    const { container } = render(
      <div>
        <button type="button">Save</button>
        <img src="/x.png" alt="A school photograph" />
      </div>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
