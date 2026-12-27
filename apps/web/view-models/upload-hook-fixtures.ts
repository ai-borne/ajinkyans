import type { MadeCopies } from "@ajinkyans/core";
import type { FormEvent } from "react";
import { vi } from "vitest";
import { REFUSAL } from "@/lib/upload-failure";

// Shared by the upload hook tests. Not a test file itself.
// What the resizer gives back for a photograph: three JPEG copies that add up to the size of the file they came from.
export function copiesOf(file: Blob): MadeCopies<Blob> {
  const jpeg = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
  return { copies: { master: jpeg(file.size - 2), display: jpeg(1), thumb: jpeg(1) }, width: 40, height: 30 };
}

export function photo(name: string, bytes = 3) {
  return new File([new Uint8Array(bytes).fill(1)], name, { type: "image/jpeg" });
}

export function form(batchYear = "2001") {
  const element = document.createElement("form");
  const fields = { batchYear, house: "karve", occasion: "sports", occasionNote: "", schoolNumbers: "" };
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.name = name;
    input.value = value;
    element.appendChild(input);
  }
  return element;
}

export function submitEvent(element: HTMLFormElement) {
  return { preventDefault: vi.fn(), currentTarget: element } as unknown as FormEvent<HTMLFormElement>;
}

export type Sent = { name: string; key: string; post: string; position: string; batchYear: string; authorization: string | null };

type Progress = { lengthComputable: boolean; loaded: number; total: number };

/**
 * What becomes of one send:
 * - added: saved and answered.
 * - limited: refused by the hourly limit, which ends the attempt.
 * - signedOut, refused: the session has ended, this photograph cannot be used.
 * - dropped: the line went before the photograph arrived. droppedAfter: it was saved, and the answer was lost.
 * - silent: nothing comes back at all.
 */
export type Fate = "added" | "limited" | "signedOut" | "refused" | "dropped" | "droppedAfter" | "silent";

const REFUSED: Partial<Record<Fate, { status: number; reason?: string }>> = {
  limited: { status: 429 },
  signedOut: { status: 401 },
  refused: { status: 400 },
};

// Stands in for the browser's address maker and for the upload route. `revoked` and `sent` fill as the hook works; `heldAddresses()` are
// the picture addresses not let go of yet, and `pictureAt(address)` is what one leads to.
// A photograph whose name starts with "held" is answered as held for review, and one that starts with "untagged" as saved without its
// school numbers. One named by `failNames` is refused by the hourly
// limit, or as a session that has ended if its name starts with "signed-out". `fates` says instead what becomes of each send of a
// photograph in turn; after the last it is added. Like the real route, it saves a photograph once for each upload key. While `hold()` is on, a send waits
// until `release()`, and `progress(name, bytes)` reports bytes sent for it in the meantime.
export function stubUploadEnvironment(failNames: () => string[], fates: Record<string, Fate[]> = {}) {
  const saved = new Map<string, string>();
  const fateOf = (name: string): Fate => {
    const next = fates[name]?.shift();
    if (next) return next;
    if (!failNames().includes(name)) return "added";
    return name.startsWith("signed-out") ? "signedOut" : "limited";
  };
  // How many the server saves before it wants to know that a person is there, and its answers to the checks.
  let limit = Infinity;
  const checks: string[] = [];
  const sent: Sent[] = [];
  const revoked: string[] = [];
  const pictures = new Map<string, Blob>();
  const waiting = new Map<string, () => void>();
  const live = new Map<string, { upload: { onprogress: ((event: Progress) => void) | null } }>();
  let holding = false;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: (picture: Blob) => {
        const address = `blob:photo-${pictures.size + 1}`;
        pictures.set(address, picture);
        return address;
      },
      revokeObjectURL: (url: string) => revoked.push(url),
    }),
  );
  class FakeRequest {
    upload: { onprogress: ((event: Progress) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    status = 0;
    responseText = "";
    private headers: Record<string, string> = {};
    open() {}
    setRequestHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
    }
    send(body: FormData) {
      const file = body.get("master") as File;
      sent.push({
        name: file.name,
        key: String(body.get("uploadKey")),
        post: String(body.get("postKey")),
        position: String(body.get("position")),
        batchYear: String(body.get("batchYear")),
        authorization: this.headers.authorization ?? null,
      });
      const respond = () => {
        live.delete(file.name);
        const bytes = [...body.values()].reduce((sum, part) => sum + (part instanceof File ? part.size : 0), 0);
        this.upload.onprogress?.({ lengthComputable: true, loaded: bytes, total: bytes });
        const fate = fateOf(file.name);
        if (fate === "silent") return;
        if (fate === "dropped") return this.onerror?.();
        const key = String(body.get("uploadKey"));
        const refused = REFUSED[fate] ?? (saved.size >= limit && !saved.has(key) ? { status: 429, reason: REFUSAL.botCheck } : undefined);
        if (!refused && !saved.has(key)) saved.set(key, file.name);
        if (fate === "droppedAfter") return this.onerror?.();
        const moderation = file.name.startsWith("held") ? "quarantined" : "clear";
        this.status = refused?.status ?? 200;
        this.responseText = JSON.stringify(
          refused ? { error: "Upload failed", reason: refused.reason } : { id: `saved-${file.name}`, moderation, ...(file.name.startsWith("untagged") && { tagsNotSaved: true }) },
        );
        this.onload?.();
      };
      live.set(file.name, this);
      if (holding) waiting.set(file.name, respond);
      else queueMicrotask(respond);
    }
    abort() {
      waiting.forEach((_respond, name) => live.get(name) === this && waiting.delete(name));
      this.onabort?.();
    }
  }
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
  return {
    sent,
    revoked,
    heldAddresses: () => [...pictures.keys()].filter((address) => !revoked.includes(address)),
    pictureAt: (address: string | undefined) => pictures.get(address ?? ""),
    /** From here the server saves so many and then asks for a check, until one is passed. `answers` are its answers to them, in turn. */
    limit(count: number, answers: (number | "dropped")[] = [200]) {
      limit = count;
      vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
        checks.push(`${path} ${String(init.body)}`);
        const status = answers.shift() ?? 200;
        if (status === "dropped") throw new TypeError("Failed to fetch");
        if (status === 200) limit = Infinity;
        return new Response("{}", { status });
      });
    },
    /** What was sent for the checks. */
    checks,
    /** The names of the photographs the server holds, one for each it saved. */
    saved: () => [...saved.values()],
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;
      for (const respond of waiting.values()) respond();
      waiting.clear();
    },
    progress: (name: string, loaded: number) => live.get(name)?.upload.onprogress?.({ lengthComputable: true, loaded, total: 1_000_000 }),
  };
}
