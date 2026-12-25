import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { parseTokens, resolveToken, THEMES } from "@/lib/css-tokens";
import { axe } from "@/screen-test/axe";
import { LandingIllustration } from "./landing-illustration";

// Phase 0's fort drawing, inlined in the landing page. It is own work, so the licence rule is simply "own"; what stands
// in for a photograph's metadata check is this: the drawing holds only plain shapes, its words come from the copy file,
// and its colours are the theme's role tokens. Nothing in it can carry hidden data, a link, a script or another picture.
const tokens = parseTokens(readFileSync(join(__dirname, "../app/globals.css"), "utf8"));

const SHAPES = new Set(["svg", "title", "desc", "g", "rect", "circle", "path"]);
const ATTRIBUTES = new Set(["viewBox", "preserveAspectRatio", "role", "class", "aria-labelledby", "aria-describedby", "id", "d", "x", "y", "width", "height", "cx", "cy", "r", "opacity"]);

function drawing() {
  render(<LandingIllustration />);
  return screen.getByRole("img", { name: copy.home.art.title });
}

describe("LandingIllustration screen", () => {
  it("is one picture named and described by the copy file's words", () => {
    const svg = drawing();
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg).toHaveAccessibleDescription(copy.home.art.description);
  });

  it("holds only plain shapes: no metadata, embedded picture, link, script or foreign content", () => {
    const svg = drawing();
    for (const element of [svg, ...svg.querySelectorAll("*")]) {
      expect(SHAPES.has(element.tagName), element.tagName).toBe(true);
      for (const { name, value } of element.attributes) {
        expect(ATTRIBUTES.has(name), `${element.tagName} ${name}`).toBe(true);
        expect(value).not.toMatch(/url\(|https?:|data:|javascript:/i);
      }
    }
  });

  it("paints every shape with a role colour from globals.css, so it follows light and dark", () => {
    const svg = drawing();
    const painted = [...svg.querySelectorAll("rect, circle, path, g")].filter((element) => !element.closest("g") || element.tagName === "g");
    expect(painted.length).toBeGreaterThan(0);
    for (const element of painted) {
      const fills = [...element.classList].filter((name) => name.startsWith("fill-"));
      expect(fills, element.outerHTML.slice(0, 60)).toHaveLength(1);
      expect(tokens[`--color-${fills[0]?.slice("fill-".length)}`], fills[0]).toBeDefined();
    }
  });

  it("flies a saffron flag in both looks, in a colour of its own and not the buttons' maroon", () => {
    const svg = drawing();
    expect(svg.querySelectorAll(".fill-flag")).toHaveLength(1);
    expect(svg.querySelector(".fill-action")).toBeNull();
    for (const theme of THEMES) {
      const flag = resolveToken(tokens, "--color-flag", theme);
      const [red, green, blue] = [1, 3, 5].map((at) => parseInt(flag.slice(at, at + 2), 16)) as [number, number, number];
      // Orange: full red, some green, next to no blue.
      expect(red, flag).toBeGreaterThan(220);
      expect(green / red, flag).toBeGreaterThan(0.35);
      expect(green / red, flag).toBeLessThan(0.65);
      expect(blue, flag).toBeLessThan(64);
    }
  });

  it("passes the accessibility check", async () => {
    const { container } = render(<LandingIllustration />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
