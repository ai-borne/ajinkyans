import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";
import { applyTheme, parseThemeChoice, readStoredTheme, saveThemeChoice, THEME_ATTRIBUTE, THEME_CHOICES, THEME_STORAGE_KEY } from "./theme.ts";
import { themeInitScript } from "./theme-script.ts";

type Store = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; removeItem: (key: string) => void };

function memoryStore(initial: Record<string, string> = {}): Store & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function fakeRoot() {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
}

const brokenStore: Store = {
  getItem: () => {
    throw new Error("storage is blocked");
  },
  setItem: () => {
    throw new Error("storage is blocked");
  },
  removeItem: () => {
    throw new Error("storage is blocked");
  },
};

describe("theme choices", () => {
  it("are Light, Dark and System, and follow the phone until told otherwise", () => {
    assert.deepEqual([...THEME_CHOICES], ["light", "dark", "system"]);
    assert.equal(parseThemeChoice(undefined), "system");
    assert.equal(parseThemeChoice(null), "system");
  });

  it("accept only the three known values and fall back to System for anything else", () => {
    for (const choice of THEME_CHOICES) assert.equal(parseThemeChoice(choice), choice);
    for (const junk of ["", "Dark", " dark", "auto", "dark; alert(1)", "<script>", 1, {}, [], true]) {
      assert.equal(parseThemeChoice(junk), "system", String(junk));
    }
  });
});

describe("the saved choice", () => {
  it("reads what was saved on this device", () => {
    assert.equal(readStoredTheme(memoryStore({ [THEME_STORAGE_KEY]: "dark" })), "dark");
    assert.equal(readStoredTheme(memoryStore({ [THEME_STORAGE_KEY]: "light" })), "light");
  });

  it("is System when nothing is saved, the value is junk, or storage is missing or blocked", () => {
    assert.equal(readStoredTheme(memoryStore()), "system");
    assert.equal(readStoredTheme(memoryStore({ [THEME_STORAGE_KEY]: "purple" })), "system");
    assert.equal(readStoredTheme(null), "system");
    assert.equal(readStoredTheme(brokenStore), "system");
  });

  it("saves Light and Dark, and clears the key for System so the phone's setting rules again", () => {
    const store = memoryStore();
    saveThemeChoice(store, "dark");
    assert.equal(store.data.get(THEME_STORAGE_KEY), "dark");
    saveThemeChoice(store, "light");
    assert.equal(store.data.get(THEME_STORAGE_KEY), "light");
    saveThemeChoice(store, "system");
    assert.equal(store.data.has(THEME_STORAGE_KEY), false);
  });

  it("never throws when the browser blocks storage (a private window), and says it did not save", () => {
    assert.doesNotThrow(() => saveThemeChoice(brokenStore, "dark"));
    assert.equal(saveThemeChoice(brokenStore, "dark"), false);
    assert.equal(saveThemeChoice(brokenStore, "system"), false);
    assert.equal(saveThemeChoice(null, "dark"), false);
  });

  it("says it saved when it did", () => {
    assert.equal(saveThemeChoice(memoryStore(), "dark"), true);
    assert.equal(saveThemeChoice(memoryStore(), "system"), true);
  });
});

describe("applying a choice to the page", () => {
  it("puts light or dark on the root element", () => {
    const root = fakeRoot();
    applyTheme(root, "dark");
    assert.equal(root.attributes.get(THEME_ATTRIBUTE), "dark");
    applyTheme(root, "light");
    assert.equal(root.attributes.get(THEME_ATTRIBUTE), "light");
  });

  it("takes the attribute off for System, so the stylesheet follows the phone", () => {
    const root = fakeRoot();
    applyTheme(root, "dark");
    applyTheme(root, "system");
    assert.equal(root.attributes.has(THEME_ATTRIBUTE), false);
  });
});

// The script that runs before the page paints, so a saved choice never flashes the other theme.
function runScript(storage: Store | "throws" | "missing") {
  const root = fakeRoot();
  const context = vm.createContext({
    document: { documentElement: root },
    get localStorage() {
      if (storage === "throws") throw new Error("blocked");
      return storage === "missing" ? undefined : storage;
    },
  });
  vm.runInContext(themeInitScript, context);
  return root.attributes.get(THEME_ATTRIBUTE) ?? null;
}

describe("the script that runs before first paint", () => {
  it("sets the saved choice on the root element", () => {
    assert.equal(runScript(memoryStore({ [THEME_STORAGE_KEY]: "dark" })), "dark");
    assert.equal(runScript(memoryStore({ [THEME_STORAGE_KEY]: "light" })), "light");
  });

  it("leaves the attribute off for System, nothing saved, junk, or blocked storage, and never throws", () => {
    assert.equal(runScript(memoryStore()), null);
    assert.equal(runScript(memoryStore({ [THEME_STORAGE_KEY]: "system" })), null);
    assert.equal(runScript(memoryStore({ [THEME_STORAGE_KEY]: "dark; alert(1)" })), null);
    assert.equal(runScript("throws"), null);
    assert.equal(runScript("missing"), null);
  });

  it("does the same as applyTheme(readStoredTheme()) for every stored value", () => {
    for (const stored of [undefined, "light", "dark", "system", "junk", "<img onerror=x>"]) {
      const store = memoryStore(stored === undefined ? {} : { [THEME_STORAGE_KEY]: stored });
      const root = fakeRoot();
      applyTheme(root, readStoredTheme(store));
      assert.equal(runScript(store), root.attributes.get(THEME_ATTRIBUTE) ?? null, String(stored));
    }
  });

  it("is a fixed piece of text that holds no stored value, and cannot run anything it was handed", () => {
    assert.equal(typeof themeInitScript, "string");
    assert.doesNotMatch(themeInitScript, /innerHTML|document\.write|eval\(|new Function|fetch\(|XMLHttpRequest|location|cookie/);
    assert.ok(themeInitScript.length < 400, `the script is ${themeInitScript.length} characters; it runs before every paint, keep it tiny`);
  });
});
