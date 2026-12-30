# Google sign-in for Cursor agents (one-time setup)

Cursor’s **built-in browser tab** cannot complete Google OAuth reliably. Agents are configured to use **your real Chrome** instead.

## 1. Install the Playwright Chrome extension

Install in the **Google Chrome desktop app**, not Cursor’s built-in browser tab. The IDE web store can show “Remove from Chrome” while **system Chrome has no extension** — Playwright only reads `~/Library/Application Support/Google/Chrome/`.

1. Run: `open -a "Google Chrome" "https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm"`
2. Use your everyday profile (e.g. **Sunil** / `Default`).
3. Click **Add to Chrome** — you should **not** already see “Remove” on first install in this app.
4. Confirm with:  
   `ls ~/Library/Application\ Support/Google/Chrome/Default/Extensions/mmlmfjhmonkocbjadbfplnigmagldckm`

## 2. Optional: skip the “approve connection” prompt every time

1. Click the Playwright extension icon → **Manage clients**.
2. Copy **PLAYWRIGHT_MCP_EXTENSION_TOKEN**.
3. Paste it into `~/.cursor/playwright-mcp.secrets` on the line:
   ```dotenv
   PLAYWRIGHT_MCP_EXTENSION_TOKEN=paste-here
   ```
4. File permissions should be user-only (`chmod 600`).

## 3. Reload MCP in Cursor

**Cursor Settings → MCP →** restart **playwright** (and project MCP if prompted), or reload the window.

On the next agent browser task:

- Chrome may open a **connect** page — approve the client and pick a tab group, **or** grant access with the token above.
- Agents run in **background** (`--background`); your main Chrome window stays usable.

## 4. Fallback profile (no extension)

If you prefer a separate Chrome profile only for agents:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$HOME/Library/Application Support/Cursor/playwright-agent-profile" \
  "https://accounts.google.com"
```

Sign in once. The global MCP server **playwright-profile** uses this directory.

## Ajinkyans app login

Sign-in is Supabase **redirect** OAuth (`use-login.ts`), on `https://ajinkyans.com` only: nobody can sign in at localhost. Agents must use **`user-playwright`** for `/login` — **not** `cursor-ide-browser` (passkeys and Google OAuth fail in the IDE tab).

## Passkeys in the IDE browser tab

The embedded Browser tab cannot show the macOS passkey sheet. If Google stalls on “Complete sign-in using your passkey,” use Playwright Chrome or click **Try another way** in system Chrome — do not debug OAuth inside the IDE browser.

## Troubleshooting

| Symptom | Fix |
|--------|-----|
| Google “browser may not be secure” | You are in the IDE browser; use Playwright + Chrome extension. |
| Stuck after Google consent | Same — popup OAuth in IDE browser is a [known Cursor limitation](https://forum.cursor.com/t/built-in-cursor-browser-window-open-popups-have-no-window-opener-so-google-sign-in-never-completes/178790). |
| Extension never connects | Ensure Chrome is running; check token in `playwright-mcp.secrets`; restart MCP. |
| Wrong Chrome profile | Set `--profile-dir-name` in `~/.cursor/mcp.json` (see Playwright extension docs; value from `chrome://version` → Profile Path). |