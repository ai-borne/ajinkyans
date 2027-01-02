import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

type Settings = { permissions: { allow: string[]; ask?: string[]; deny: string[] } };

const settings = JSON.parse(readFileSync(join(import.meta.dirname, "../../../.claude/settings.json"), "utf8")) as Settings;
const { allow, ask = [], deny } = settings.permissions;

/** One command against one rule, as code.claude.com/docs/en/permissions describes it: `*` is any text, and a lone ` *` at the end may be missing. */
function matches(rule: string, command: string): boolean {
  const pattern = /^Bash\((.*)\)$/.exec(rule)?.[1];
  if (pattern === undefined) return false;
  if (pattern.indexOf("*") === pattern.length - 1 && pattern.endsWith(" *") && command === pattern.slice(0, -2)) return true;
  const source = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*");
  return new RegExp(`^${source}$`, "s").test(command);
}

/** Claude Code looks at deny first, then ask, then allow. */
function outcome(command: string): "refused" | "asks" | "allowed" | "no rule" {
  if (deny.some((rule) => matches(rule, command))) return "refused";
  if (ask.some((rule) => matches(rule, command))) return "asks";
  return allow.some((rule) => matches(rule, command)) ? "allowed" : "no rule";
}

/** The ways Cloudflare's command is started in this repository. */
const CF = ["cf", "npx cf", "pnpm cf", "pnpm exec cf", "pnpm --filter web exec cf", "node_modules/.bin/cf", "./apps/web/node_modules/.bin/cf"];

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

  it("refuses the file that holds the database password", () => {
    for (const rule of ["Read(~/.pgpass)", "Edit(~/.pgpass)"]) assert.ok(deny.includes(rule), rule);
  });

  it("refuses a deploy script started with node, the same as through pnpm", () => {
    for (const script of ["deploy-production", "deploy-vault"]) {
      for (const command of [
        `node --import ./test-register.mjs --experimental-strip-types scripts/${script}.ts`,
        `node apps/web/scripts/${script}.ts --deploy`,
        `pnpm --filter web exec node scripts/${script}.ts --deploy`,
      ]) {
        assert.equal(outcome(command), "refused", command);
      }
    }
  });

  it("refuses a deploy script started by its name, with or without run, from any folder", () => {
    for (const script of ["deploy:production", "deploy:vault"]) {
      for (const start of ["pnpm", "pnpm run", "pnpm --filter web", "pnpm --filter web run", "pnpm -C apps/web", "pnpm -C apps/web run"]) {
        for (const command of [`${start} ${script}`, `${start} ${script} --deploy`]) assert.equal(outcome(command), "refused", command);
      }
    }
  });

  it("keeps every pre-approved pnpm check allowed: no refusal reaches one", () => {
    const checks = allow.flatMap((rule) => /^Bash\((pnpm [^*]+)\)$/.exec(rule)?.[1] ?? []);
    assert.ok(checks.length > 0);
    for (const command of checks) assert.equal(outcome(command), "allowed", command);
  });

  it("refuses GitHub's secrets", () => {
    for (const command of ["gh secret", "gh secret list", "gh secret set NAME"]) assert.equal(outcome(command), "refused", command);
  });

  it("refuses Cloudflare's deploy, delete and secret commands, however cf is started", () => {
    for (const cf of CF) {
      for (const rest of [
        "deploy",
        "deploy --yes",
        "--profile name deploy",
        "workers deployments create",
        "workers delete name",
        "r2 objects bulk-delete name",
        "workers secrets update name",
        "secrets-store secrets list",
        "turnstile widgets rotate-secret id",
      ]) {
        assert.equal(outcome(`${cf} ${rest}`), "refused", `${cf} ${rest}`);
      }
    }
  });

  it("asks before the rest of cf, so that reading the live site's records stays possible", () => {
    for (const cf of CF) {
      for (const rest of ["--version", "workers versions list", "workers deployments list", "sql query x", "dns records create"]) {
        assert.equal(outcome(`${cf} ${rest}`), "asks", `${cf} ${rest}`);
      }
    }
  });

  it("asks before psql and never refuses it: a migration needs it after Sunil's yes", () => {
    for (const command of ["psql", "psql --version", "psql -X -q -1 -f supabase/migrations/a.sql", "/opt/homebrew/bin/psql -c x"]) {
      assert.equal(outcome(command), "asks", command);
    }
  });

  it("leaves everyday work alone when it only mentions these commands", () => {
    assert.equal(outcome('git commit -m "Ask before cf and psql, refuse cf delete"'), "allowed");
    assert.equal(outcome("pnpm --filter web test:unit"), "allowed");
    for (const command of ["node --test lib/production-deploy.test.ts", "grep -rn psql docs", "ls node_modules/cf"]) {
      assert.equal(outcome(command), "no rule", command);
    }
  });
});
