import type { MadeCopies } from "@ajinkyans/core";
import type { FormEvent } from "react";
import { vi } from "vitest";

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

export type Sent = { name: string; key: string; post: string; position: string; token: string; batchYear: string; authorization: string | null };

type Progress = { lengthComputable: boolean; loaded: number; total: number };

// Stands in for the browser's address maker and for the upload route. `revoked` and `sent` fill as the hook works.
// A photograph whose name starts with "held" is answered as held for review, and one that fails and starts with "signed-out" as a
// session that has ended. While `hold()` is on, a send waits
// until `release()`, and `progress(name, bytes)` reports bytes sent for it in the meantime.
export function stubUploadEnvironment(failNames: () => string[]) {
  const sent: Sent[] = [];
  const revoked: string[] = [];
  const waiting = new Map<string, () => void>();
  const live = new Map<string, { upload: { onprogress: ((event: Progress) => void) | null } }>();
  let holding = false;
  let urls = 0;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => `blob:photo-${(urls += 1)}`, revokeObjectURL: (url: string) => revoked.push(url) }),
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
        token: String(body.get("turnstileToken")),
        batchYear: String(body.get("batchYear")),
        authorization: this.headers.authorization ?? null,
      });
      const respond = () => {
        live.delete(file.name);
        this.upload.onprogress?.({ lengthComputable: true, loaded: file.size, total: file.size });
        const failed = failNames().includes(file.name);
        const moderation = file.name.startsWith("held") ? "quarantined" : "clear";
        this.status = !failed ? 200 : file.name.startsWith("signed-out") ? 401 : 400;
        this.responseText = JSON.stringify(failed ? { error: "Upload failed" } : { id: `saved-${file.name}`, moderation });
        this.onload?.();
      };
      live.set(file.name, this);
      if (holding) waiting.set(file.name, respond);
      else queueMicrotask(respond);
    }
  }
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
  return {
    sent,
    revoked,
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
