import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

// Where the database lives is written down once, in docs/runbooks/database.md. Everything else that names the project
// (the editor's Supabase connection, the README, the backup job) must agree with it, and no secret may sit in any of them.
const repo = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const RUNBOOK = "docs/runbooks/database.md";
const OLD_SYDNEY_REF = "adpszguxhpuvnmajradg";

const documented = (label: string) => new RegExp(`^- ${label}: \`([^\`]+)\``, "m").exec(read(RUNBOOK))?.[1];

describe("where the database lives", () => {
  it("is written down once: a Mumbai project, its ref and its Postgres major version", () => {
    assert.equal(documented("Region"), "ap-south-1");
    assert.match(documented("Project ref") ?? "", /^[a-z]{20}$/);
    assert.equal(documented("Postgres major version"), "17");
  });

  it("points the editor's Supabase connection at that project, and not at the old Sydney one", () => {
    const mcp = read(".cursor/mcp.json");
    assert.ok(mcp.includes(`project_ref=${documented("Project ref")}&`), "the connection uses the documented ref");
    assert.ok(!mcp.includes(OLD_SYDNEY_REF));
  });

  it("tells whoever sets the project up to choose Mumbai by its code, in the README", () => {
    const readme = read("README.md");
    assert.match(readme, /ap-south-1/);
    assert.doesNotMatch(readme, /region close to India/i, "a vague region is how the project ended up in Sydney");
    assert.ok(readme.includes(RUNBOOK));
  });

  it("backs up with a Postgres client of the same major version as the server, from one named package", () => {
    const backup = read(".github/workflows/backup.yml");
    const major = documented("Postgres major version");
    assert.ok(backup.includes(`postgresql-client-${major}`), "pg_dump refuses a server newer than itself");
    assert.doesNotMatch(backup, /install -y postgresql-client gnupg/, "the unversioned package follows the runner's Ubuntu, not the server");
    assert.match(backup, /secrets\.SUPABASE_DB_URL/);
  });

  it("holds no password, key or connection string with a password in it", () => {
    for (const path of [RUNBOOK, ".cursor/mcp.json", "README.md", ".github/workflows/backup.yml"]) {
      const text = read(path);
      assert.doesNotMatch(text, /sb_secret_[A-Za-z0-9_-]{8,}/, path);
      assert.doesNotMatch(text, /eyJ[A-Za-z0-9_-]{20,}\./, path);
      assert.doesNotMatch(text, /postgres(ql)?:\/\/[^\s:@]+:(?!\[|<|\$|\{)[^\s@]+@/, path);
    }
  });
});
