import type { FormEvent } from "react";
import { vi } from "vitest";

// Shared by the upload hook tests. Not a test file itself.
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

export type Sent = { name: string; key: string; token: string; batchYear: string; authorization: string | null };

// Stands in for the browser's address maker and for the upload route. `revoked` and `sent` fill as the hook works.
export function stubUploadEnvironment(failNames: () => string[]) {
  const sent: Sent[] = [];
  const revoked: string[] = [];
  let urls = 0;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => `blob:photo-${(urls += 1)}`, revokeObjectURL: (url: string) => revoked.push(url) }),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: FormData; headers?: Record<string, string> }) => {
      const file = init.body.get("file") as File;
      sent.push({
        name: file.name,
        key: String(init.body.get("uploadKey")),
        token: String(init.body.get("turnstileToken")),
        batchYear: String(init.body.get("batchYear")),
        authorization: init.headers?.authorization ?? null,
      });
      if (failNames().includes(file.name)) return { ok: false, json: async () => ({ error: "Upload failed" }) };
      return { ok: true, json: async () => ({ id: `saved-${file.name}`, moderation: "clear" }) };
    }),
  );
  return { sent, revoked };
}
