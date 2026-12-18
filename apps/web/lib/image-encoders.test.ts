import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SamplingFilter, resize } from "@cf-wasm/photon/node";
import { DERIVED_JPEG_QUALITY, DISPLAY_MAX_EDGE, THUMB_MAX_EDGE } from "@ajinkyans/core";
import { sampleSpecs, samplePhotonImage } from "./image-fixtures.ts";
import { fittedSize } from "./image-sizes.ts";

// Step 1 of the thumbnail phase: measure what every encoder Photon offers makes, before choosing one.
// Photon offers PNG, JPEG (with a quality) and WebP (no quality setting). The table printed here is the evidence.
describe("what each Photon encoder makes", () => {
  const rows: { picture: string; size: string; png: number; webp: number; jpeg: number }[] = [];

  for (const spec of sampleSpecs) {
    for (const [label, edge] of [
      ["display", DISPLAY_MAX_EDGE],
      ["thumb", THUMB_MAX_EDGE],
    ] as const) {
      it(`encodes the ${spec.name} at ${label} size three ways`, () => {
        const source = samplePhotonImage(spec);
        const target = fittedSize(spec.width, spec.height, edge);
        const small = resize(source, target.width, target.height, SamplingFilter.Lanczos3);
        try {
          const png = small.get_bytes().byteLength;
          const webp = small.get_bytes_webp().byteLength;
          const jpeg = small.get_bytes_jpeg(DERIVED_JPEG_QUALITY).byteLength;
          rows.push({ picture: `${spec.name} ${label}`, size: `${target.width}x${target.height}`, png, webp, jpeg: jpeg });
          assert.ok(png > 0 && webp > 0 && jpeg > 0);
        } finally {
          small.free();
          source.free();
        }
      });
    }
  }

  it("prints the sizes", () => {
    const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
    const lines = rows.map((row) => `${row.picture.padEnd(24)} ${row.size.padEnd(10)} png ${kb(row.png).padStart(10)}  webp ${kb(row.webp).padStart(10)}  jpeg ${kb(row.jpeg).padStart(9)}`);
    console.log(`\nencoder sizes\n${lines.join("\n")}`);
    assert.equal(rows.length, sampleSpecs.length * 2);
  });

  it("shows the WebP encoder is lossless, so it cannot make a small thumbnail", () => {
    const wide = rows.find((row) => row.picture === "wide group thumb");
    assert.ok(wide);
    // A lossy encoder would land near the JPEG size. A lossless one lands near PNG.
    assert.ok(wide.webp > wide.jpeg * 2, `webp ${wide.webp} should be far above jpeg ${wide.jpeg}`);
  });
});
