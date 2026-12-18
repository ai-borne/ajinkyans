import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { clientCode, packageName, staticImports } from "./import-graph.ts";

describe("staticImports", () => {
  it("lists what a file loads when the page loads, and nothing it loads later or never", () => {
    const source = `
      "use client";
      import { a } from "./a";
      import b, { type B } from "@/lib/b";
      import type { OnlyAType } from "./types";
      import "side-effect-package";
      export { c } from "../c";
      export type { D } from "./d";
      const later = () => import("./later");
      // import { commented } from "./commented";
      /* import { blocked } from "./blocked"; */
      const text = "import { quoted } from './quoted'";
    `;
    assert.deepEqual(staticImports(source).sort(), ["../c", "./a", "@/lib/b", "side-effect-package"]);
  });

  it("reads an import that spans several lines", () => {
    const source = `import {\n  one,\n  two,\n} from "./multi";\nexport * from "./star";`;
    assert.deepEqual(staticImports(source).sort(), ["./multi", "./star"]);
  });
});

describe("packageName", () => {
  it("names the package for plain, deep and scoped specifiers, and nothing for local ones", () => {
    assert.equal(packageName("sonner"), "sonner");
    assert.equal(packageName("next/navigation"), "next");
    assert.equal(packageName("@supabase/ssr"), "@supabase/ssr");
    assert.equal(packageName("@ajinkyans/core/client"), "@ajinkyans/core");
    assert.equal(packageName("./local"), null);
    assert.equal(packageName("../local"), null);
    assert.equal(packageName("@/lib/local"), null);
  });
});

describe("clientCode", () => {
  const root = mkdtempSync(join(tmpdir(), "import-graph-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const put = (path: string, source: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  };

  put("page.tsx", `import { Form } from "@/components/form";\nimport { read } from "@/lib/server-only";\nexport default function Page() {}`);
  put("lib/server-only.ts", `import { createServerClient } from "server-package";\nexport const read = 1;`);
  put("components/form.tsx", `"use client";\nimport { useHook } from "@/view-models/use-form";\nimport { Button } from "./button";`);
  put("components/button.tsx", `import { cva } from "class-variance-authority";\nexport const Button = 1;`);
  put("view-models/use-form.ts", `import { toast } from "heavy-package";\nconst later = () => import("@/lib/lazy");\nexport const useHook = 1;`);
  put("lib/lazy.ts", `import { big } from "lazy-package";\nexport const lazy = 1;`);
  put("components/unrelated.tsx", `"use client";\nimport { x } from "unrelated-package";`);

  const result = clientCode([join(root, "page.tsx")], root);

  it("starts counting at the first client file, so server-only code is not counted", () => {
    assert.equal(result.packages.has("server-package"), false);
    assert.equal(result.files.has("lib/server-only.ts"), false);
    assert.equal(result.files.has("page.tsx"), false);
  });

  it("follows everything a client file loads, with or without its own directive", () => {
    assert.deepEqual([...result.files].sort(), ["components/button.tsx", "components/form.tsx", "view-models/use-form.ts"]);
    assert.deepEqual([...result.packages].sort(), ["class-variance-authority", "heavy-package"]);
  });

  it("leaves out what is only loaded on demand, and client files nothing reaches", () => {
    assert.equal(result.files.has("lib/lazy.ts"), false);
    assert.equal(result.packages.has("lazy-package"), false);
    assert.equal(result.packages.has("unrelated-package"), false);
  });

  it("says which file brought a package in, so a failure points at the cause", () => {
    assert.deepEqual(result.importers.get("heavy-package"), ["view-models/use-form.ts"]);
  });
});
