import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoreClient } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { SupabaseContext } from "./providers-context";
import { PhotoPageActions } from "./photo-page-actions";

// The photograph's own page row with the real view-model; only the database is stood in for.
const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
let rpc: ReturnType<typeof vi.fn>;
let writes: unknown[][];

function client() {
  writes = [];
  rpc = vi.fn(async () => {
    throw new Error("the photograph's page asks for no likes: they come with the page");
  });
  const builder: Record<string, unknown> = {};
  for (const method of ["upsert", "delete", "eq"]) {
    builder[method] = (...args: unknown[]) => {
      writes.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null });
  return { rpc, from: () => builder } as unknown as CoreClient;
}

function page(held = false) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queries}>
      <SupabaseContext.Provider value={client()}>
        <PhotoPageActions
          photoId={photoId}
          updatedAt={null}
          role="alumnus"
          held={held}
          memberId="member-1"
          uploader={{ id: "uploader-1", name: "Meera" }}
          likes={{ count: 1, liked: false }}
        />
      </SupabaseContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => window.history.replaceState(null, ""));

describe("PhotoPageActions screen", () => {
  it("shows the count the page came with, asking for nothing, and a tap on Like counts it at once", async () => {
    page();
    expect(screen.getByText(copy.likes.count(1))).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: copy.likes.like }));
    expect(screen.getByRole("button", { name: copy.likes.like })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(copy.likes.count(2))).toBeInTheDocument();
    expect(writes[0]).toEqual(["upsert", { photo_id: photoId }, { onConflict: "photo_id,profile_id", ignoreDuplicates: true }]);
  });

  it("shows nothing and asks nothing for a held photograph", () => {
    const { container } = page(true);
    expect(container).toBeEmptyDOMElement();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = page();
    await waitFor(() => expect(screen.getByText(copy.likes.count(1))).toBeInTheDocument());
    expect(await axe(container)).toHaveNoViolations();
  });
});
