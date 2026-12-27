// Deploys the program that copies the photographs to the vault (vault/worker.ts). It is rarely needed: only when that program changed.
//
//   Check only (sends nothing):  pnpm --filter web deploy:vault
//   For real:                    pnpm --filter web deploy:vault -- --deploy
//
// Before the first time, the bucket and its two rules have to be there: docs/runbooks/photo-copies.md, which also says how to check that
// it works and how to stop it. The site's own deploy (scripts/deploy-production.ts) neither needs nor touches this one.
import { parseDeployArgs, planSecrets, secretNamesOf, withSecretsFile } from "../lib/production-deploy";
import vault from "../vault/cloudflare.config.ts";
import { ACCOUNT, NO_ACCOUNT, cfBin, checkedCommit, readEnvFile, root, run, stop } from "./deploy-steps";

const args = parseDeployArgs(process.argv.slice(2));
if (!args.ok) stop([args.message], 2);

const plan = planSecrets(secretNamesOf(vault.worker.env as Record<string, { type: string }>), readEnvFile(".dev.vars"));
const account = readEnvFile(".env")[ACCOUNT];
if (!plan.ok || !account) stop([...(plan.ok ? [] : plan.problems), ...(account ? [] : [NO_ACCOUNT])]);
for (const note of plan.notes) console.log(note);

const head = checkedCommit();
if (!args.deploy) {
  console.log("Checked only. Nothing was sent. Add -- --deploy to deploy.");
  process.exit(0);
}

const env = { ...process.env, [ACCOUNT]: account, APP_RELEASE: head };
try {
  await run("pnpm", ["exec", "vite", "build", "vault"], env);
  await withSecretsFile(plan.secrets, (path) =>
    run(process.execPath, [cfBin, "deploy", "--prebuilt", "--mode", "production", "--message", head, "--secrets-file", path], env, `${root}/vault`),
  );
  console.log("Deployed. It copies at 23 minutes past every hour.");
} catch (error) {
  stop([error instanceof Error ? error.message : "The deploy stopped."]);
}
