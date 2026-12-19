import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { WHATSAPP_SHARE_BASE, batchInviteLink, batchSharePath, shareLink, shareMessage } from "./whatsapp-share.ts";

const origin = "https://ajinkyans.com";

function sharedText(link: string | null) {
  assert.ok(link);
  const url = new URL(link);
  return url.searchParams.get("text") ?? "";
}

describe("share path", () => {
  it("points at the batch page for a valid pass-out year", () => {
    assert.equal(batchSharePath("1978"), "/batch/1978");
    assert.equal(batchSharePath(" 1978 "), "/batch/1978");
  });

  it("falls back to the home page when the year is missing or not a year", () => {
    for (const raw of ["", "abc", "1978.5", "1800", "99999", "../admin", "1978/../me", null, undefined]) {
      assert.equal(batchSharePath(raw), "/", String(raw));
    }
  });
});

describe("share message", () => {
  it("names the batch and the count, then the link", () => {
    const message = shareMessage({ count: 3, batchYear: 1978, url: `${origin}/batch/1978` });
    assert.equal(message, `${copy.share.message(3, 1978)}\n${origin}/batch/1978`);
    assert.match(message, /3 photographs/);
    assert.match(message, /1978/);
  });

  it("reads naturally for one photograph and for no batch", () => {
    assert.match(copy.share.message(1, 1978), /a photograph/);
    assert.doesNotMatch(copy.share.message(1, null), /undefined|null|NaN/);
    assert.doesNotMatch(copy.share.message(2, null), /undefined|null|NaN/);
  });
});

describe("whatsapp link", () => {
  it("opens the WhatsApp chooser with the message and the batch link", () => {
    const link = shareLink({ count: 2, rawBatchYear: "1978", origin });
    assert.ok(link?.startsWith(`${WHATSAPP_SHARE_BASE}?text=`));
    const text = sharedText(link);
    assert.equal(text, shareMessage({ count: 2, batchYear: 1978, url: "https://ajinkyans.com/batch/1978" }));
  });

  it("shares the home page when no batch year was given", () => {
    const text = sharedText(shareLink({ count: 1, rawBatchYear: "", origin }));
    assert.ok(text.endsWith("\nhttps://ajinkyans.com/"));
    assert.equal(text.includes("/batch/"), false);
  });

  it("encodes the text so nothing can add a second parameter", () => {
    const link = shareLink({ count: 1, rawBatchYear: "1978", origin }) ?? "";
    assert.equal(new URL(link).searchParams.size, 1);
    assert.equal(link.includes("\n"), false);
  });

  it("shares nothing when no photograph is visible to the batch", () => {
    assert.equal(shareLink({ count: 0, rawBatchYear: "1978", origin }), null);
    assert.equal(shareLink({ count: -1, rawBatchYear: "1978", origin }), null);
    assert.equal(shareLink({ count: Number.NaN, rawBatchYear: "1978", origin }), null);
  });

  it("refuses an origin that is not a plain web address", () => {
    for (const bad of ["", "not a url", "javascript:alert(1)", "data:text/html,hi", "ftp://ajinkyans.com"]) {
      assert.equal(shareLink({ count: 1, rawBatchYear: "1978", origin: bad }), null, bad);
    }
  });

  it("keeps only the origin, so no query, fragment, path or sign-in details leak", () => {
    const dirty = "https://member:secret@ajinkyans.com/photo/abc?token=signed#frag";
    const text = sharedText(shareLink({ count: 1, rawBatchYear: "1978", origin: dirty }));
    assert.ok(text.endsWith("\nhttps://ajinkyans.com/batch/1978"));
    for (const leak of ["member", "secret", "token", "signed", "frag", "/photo/"]) {
      assert.equal(text.includes(leak), false, leak);
    }
  });

  it("never carries a photograph address or a signed link", () => {
    const text = sharedText(shareLink({ count: 5, rawBatchYear: "1978", origin }));
    for (const leak of ["/photo/", "/api/", "/g/", "X-Amz", "Signature", "token", "r2.cloudflarestorage"]) {
      assert.equal(text.includes(leak), false, leak);
    }
  });
});

describe("batch invite from the Share sheet", () => {
  it("tells the batch where its photographs are, with the batch page and nothing else", () => {
    const link = batchInviteLink({ year: 1978, origin });
    assert.ok(link?.startsWith(`${WHATSAPP_SHARE_BASE}?text=`));
    assert.equal(new URL(link ?? "").searchParams.size, 1);
    assert.equal(sharedText(link), `${copy.share.invite(1978)}\n${origin}/batch/1978`);
  });

  it("shares nothing for a year that is not a valid pass-out year, or an origin that is not a plain web address", () => {
    for (const year of [1800, 99999, 1978.5, Number.NaN]) assert.equal(batchInviteLink({ year, origin }), null, String(year));
    for (const bad of ["", "javascript:alert(1)", "ftp://ajinkyans.com"]) assert.equal(batchInviteLink({ year: 1978, origin: bad }), null, bad);
  });

  it("never carries a photograph address, a school number, a signed link or sign-in details", () => {
    const text = sharedText(batchInviteLink({ year: 1978, origin: "https://member:secret@ajinkyans.com/photo/abc?token=1#f" }));
    assert.ok(text.endsWith("\nhttps://ajinkyans.com/batch/1978"));
    for (const leak of ["/photo/", "/api/", "/g/", "token", "secret", "member:", "School No", "Signature"]) {
      assert.equal(text.includes(leak), false, leak);
    }
  });
});
