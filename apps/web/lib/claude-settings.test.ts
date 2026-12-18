import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

type Settings = { permissions: { allow: string[]; deny: string[] } };

const settings = JSON.parse(readFileSync(join(import.meta.dirname, "../../../.claude/settings.json"), "utf8")) as Settings;
const { allow, deny } = settings.permissions;

describe("Claude Code project settings", () => {
  it("pre-approves the pnpm checks", () => {
    for (const command of ["install", "test", "lint", "typecheck", "build", "audit"]) {
      assert.ok(
        allow.some((rule) => rule.startsWith(`Bash(pnpm ${command}`) || rule.startsWith(`Bash(pnpm --filter web ${command}`)),
        `pnpm ${command}`,
      );
    }
  });

  it("pre-approves read-only git and normal feature-branch git", () => {
    for (const command of ["status", "diff", "log", "add", "commit", "checkout -b"]) {
      assert.ok(allow.some((rule) => rule.startsWith(`Bash(git ${command}`)), `git ${command}`);
    }
    const pushes = allow.filter((rule) => rule.startsWith("Bash(git push"));
    assert.ok(pushes.length > 0);
    for (const rule of pushes) assert.match(rule, /feature\//, rule);
  });

  it("never pre-approves a whole tool, a bare git or pnpm, a deploy, a delete, or a secret", () => {
    for (const rule of allow) {
      assert.doesNotMatch(rule, /^Bash\(\*\)$|^Bash\((git|pnpm|npx|node|sh|bash) \*\)$|^Bash\($/, rule);
      assert.doesNotMatch(rule, /deploy|wrangler|supabase|rm |sudo|curl|--force|\.env|\.dev\.vars|secret/i, rule);
      assert.ok(rule.startsWith("Bash(git ") || rule.startsWith("Bash(pnpm "), rule);
    }
  });

  it("denies deploys, recursive deletes, forced or main pushes, merges, and secret files", () => {
    for (const rule of [
      "Bash(pnpm deploy*)",
      "Bash(pnpm --filter web deploy*)",
      "Bash(wrangler *)",
      "Bash(supabase *)",
      "Bash(rm -rf *)",
      "Bash(sudo *)",
      "Bash(git push --force*)",
      "Bash(git push * --force*)",
      "Bash(git push * main)",
      "Bash(git reset --hard*)",
      "Bash(gh pr merge*)",
      "Read(**/.env)",
      "Read(**/.dev.vars)",
      "Edit(**/.env)",
      "Edit(**/.dev.vars)",
    ]) {
      assert.ok(deny.includes(rule), rule);
    }
  });
});
