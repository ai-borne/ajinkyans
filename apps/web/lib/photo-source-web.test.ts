import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { webPhotoSource } from "./photo-source-web.ts";
import { UPLOAD_ACCEPT } from "./upload-accept.ts";

// A made-up page: what the browser's file chooser needs of one, and no more.
class MadeUpInput extends EventTarget {
  type = "";
  accept = "";
  multiple = false;
  className = "";
  tabIndex = 0;
  files: File[] | null = null;
  attributes = new Map<string, string>();
  setAttribute = (name: string, value: string) => void this.attributes.set(name, value);
  onPage = false;
  clicked = 0;
  click = () => void (this.onPage && (this.clicked += 1));
  remove = () => void (this.onPage = false);
  /** The member chose these, or closed the chooser. */
  choose = (files: File[]) => {
    this.files = files;
    this.dispatchEvent(new Event("change"));
  };
  cancel = () => this.dispatchEvent(new Event("cancel"));
}

const photo = (name: string) => new File(["x"], name, { type: "image/jpeg" });
let inputs: MadeUpInput[];
let source: ReturnType<typeof webPhotoSource>;

beforeEach(() => {
  inputs = [];
  const page = {
    createElement: () => {
      inputs.push(new MadeUpInput());
      return inputs.at(-1)!;
    },
    body: { appendChild: (input: MadeUpInput) => void (input.onPage = true) },
  };
  source = webPhotoSource(() => page as unknown as Document);
});

describe("the browser's own photographs", () => {
  // A browser opens its chooser only while it is still answering the tap, so nothing may be waited for first.
  it("are asked for before the call is over", () => {
    void source.choose(20);
    assert.equal(inputs[0]!.clicked, 1);
  });

  it("come back as they were chosen, and nothing is left on the page", async () => {
    const chosen = source.choose(20);
    const files = [photo("a.jpg"), photo("b.jpg")];
    inputs[0]!.choose(files);
    assert.deepEqual(await chosen, files);
    assert.equal(inputs[0]!.onPage, false);
  });

  it("are none when the member closes the chooser, and nothing is left on the page", async () => {
    const chosen = source.choose(20);
    inputs[0]!.cancel();
    assert.deepEqual(await chosen, []);
    assert.equal(inputs[0]!.onPage, false);
  });

  it("are only of the kinds the app takes, and one alone when there is room for one", () => {
    void source.choose(20);
    void source.choose(1);
    assert.deepEqual(inputs.map(({ type, accept, multiple }) => ({ type, accept, multiple })), [
      { type: "file", accept: UPLOAD_ACCEPT, multiple: true },
      { type: "file", accept: UPLOAD_ACCEPT, multiple: false },
    ]);
  });

  it("are asked for out of sight, out of hearing and out of the keyboard's way", () => {
    void source.choose(20);
    assert.equal(inputs[0]!.className, "sr-only");
    assert.equal(inputs[0]!.tabIndex, -1);
    assert.equal(inputs[0]!.attributes.get("aria-hidden"), "true");
  });

  // Older browsers never say that a chooser was closed. The next tap must not leave the first one waiting for ever.
  it("end a request that was never answered when they are asked for again", async () => {
    const first = source.choose(20);
    const second = source.choose(20);
    assert.deepEqual(await first, []);
    assert.equal(inputs[0]!.onPage, false);
    inputs[1]!.choose([photo("a.jpg")]);
    assert.equal((await second).length, 1);
  });
});
