import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { photoImagePath, photoVersion } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { loadFirstPhotos } from "@/lib/first-photos";
import { readPhotoLink } from "@/lib/photo-link";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { postsOf } from "@/screen-test/photo-post";
import { openFromServer } from "@/screen-test/open-from-server";
import ArchiveLayout from "./archive/layout";
import BatchLayout from "./batch/[year]/layout";

// The layouts of the Feed and a Batch page put the first photographs into the server's own answer. They are the real ones;
// only who is asking, what the browser asks for and the database's answer are made up.
const { asked, env, memberSession, readFirstPhotos, viewer } = vi.hoisted(() => ({
  asked: { wholePage: true },
  env: { PHOTO_LINK_SECRET: undefined as string | undefined },
  memberSession: vi.fn(),
  readFirstPhotos: vi.fn(),
  viewer: { now: null as unknown },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not-found");
  },
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("@/lib/placeholder-request-server", () => ({ isPlaceholderRequest: async () => false, isWholePageRequest: async () => asked.wholePage }));
vi.mock("@/lib/viewer", () => ({
  memberSession,
  getViewer: async () => viewer.now,
  requireVouched: async () => {
    const { profile } = viewer.now as { profile: { status: string } | null };
    if (profile?.status !== "vouched") throw new Error("redirect /waiting");
    return viewer.now;
  },
}));
vi.mock("@/lib/env", () => ({ workerEnv: () => env }));
vi.mock("@/lib/photo-read", () => ({ readFirstPhotos }));
// Stands in for the screen itself, and says what it was handed.
vi.mock("@/components/archive-browser", () => ({
  ArchiveBrowser: ({ title, firstPosts, ...rest }: { title: string; firstPosts: { id: string }[]; presetBatch?: number; memberId: string }) => (
    <p>{`${title} for ${rest.memberId}, batch ${rest.presetBatch}: ${firstPosts.map(({ id }) => id).join(" ")}`}</p>
  ),
}));

const client = { the: "member's own client" };
const member = (status = "vouched") => ({ userId: "m1", vouchingEnabled: true, profile: { id: "m1", role: "alumnus", passout_year: 1998, status } });
const feed = () => ArchiveLayout({ children: "the page" });
const batch = (year: string) => BatchLayout({ children: "the page", params: Promise.resolve({ year }) });

beforeEach(() => {
  asked.wholePage = true;
  viewer.now = member();
  memberSession.mockReset().mockResolvedValue({ supabase: client, identity: { userId: "m1" } });
  readFirstPhotos.mockReset().mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
});

describe("the first photographs, in the server's own answer", () => {
  it("are read through the member's own session and handed to the Feed", async () => {
    openFromServer(await feed());
    expect(screen.getByText(`${copy.nav.feed} for m1, batch undefined: p1 p2`)).toBeInTheDocument();
    expect(readFirstPhotos.mock.calls).toEqual([[client, null]]);
  });

  it("are that year's on a Batch page", async () => {
    openFromServer(await batch("1998"));
    expect(screen.getByText(`${copy.batch.title(1998)} for m1, batch 1998: p1 p2`)).toBeInTheDocument();
    expect(readFirstPhotos.mock.calls).toEqual([[client, 1998]]);
  });

  for (const [name, open] of [["the Feed", feed], ["a Batch page", () => batch("1998")]] as const) {
    it(`leave ${name} to its page when the read fails`, async () => {
      readFirstPhotos.mockResolvedValue(null);
      openFromServer(<>{await open()}</>);
      expect(screen.getByText("the page")).toBeInTheDocument();
    });

    it(`are not read for a tap inside the app to ${name}, which may already have them`, async () => {
      asked.wholePage = false;
      openFromServer(<>{await open()}</>);
      expect(screen.getByText("the page")).toBeInTheDocument();
      expect(readFirstPhotos).not.toHaveBeenCalled();
    });
  }
});

describe("the links of the first photographs", () => {
  const me = "11111111-1111-4111-8111-111111111111";
  const uploader = "22222222-2222-4222-8222-222222222222";
  const card = photoCard(cardId(1), { uploader_id: uploader });

  it("are signed for the member who asked, so their pictures need no second look at the database", async () => {
    env.PHOTO_LINK_SECRET = "made-up-link-secret-for-this-test-only";
    memberSession.mockResolvedValue({ supabase: client, identity: { userId: me } });
    readFirstPhotos.mockResolvedValue(postsOf([card]));
    const first = (await loadFirstPhotos(null))!.posts[0]!.photos[0];
    const url = new URL(photoImagePath(card.id, "thumb", photoVersion(card.updated_at), first!.link), "https://ajinkyans.test").href;
    const ask = { secret: env.PHOTO_LINK_SECRET, id: card.id, variant: "thumb", url, now: Date.now() };
    expect(await readPhotoLink({ ...ask, memberId: me })).toEqual({ version: photoVersion(card.updated_at), uploaderId: uploader });
    expect(await readPhotoLink({ ...ask, memberId: uploader })).toBeNull();
  });

  it("are left out when there is no secret, and the photographs still come", async () => {
    env.PHOTO_LINK_SECRET = undefined;
    readFirstPhotos.mockResolvedValue(postsOf([card]));
    expect((await loadFirstPhotos(null))!.posts).toEqual(postsOf([card]));
  });
});

describe("the first photographs and who may see them", () => {
  it("never reach a member who may not be here, whatever the database answered", async () => {
    viewer.now = member("pending");
    await expect(feed()).rejects.toThrow("redirect /waiting");
    const { container } = openFromServer(<>{await batch("1998")}</>);
    expect(container).toHaveTextContent(/^the page$/);
  });

  it("never reach someone with no profile yet", async () => {
    viewer.now = { ...member(), profile: null };
    openFromServer(<>{await batch("1998")}</>);
    expect(screen.getByText("the page")).toBeInTheDocument();
  });

  it("are not asked for on behalf of a signed-out visitor, or without a database", async () => {
    viewer.now = { userId: null, vouchingEnabled: true, profile: null };
    for (const session of [{ supabase: client, identity: null }, null]) {
      memberSession.mockResolvedValue(session);
      openFromServer(<>{await batch("1998")}</>);
    }
    expect(readFirstPhotos).not.toHaveBeenCalled();
  });

  it("are not asked for when the address is no batch at all", async () => {
    await expect(batch("not-a-year")).rejects.toThrow("not-found");
    expect(readFirstPhotos).not.toHaveBeenCalled();
  });
});
