import { myPhotosQueryOptions, postsQueryOptions } from "@ajinkyans/core/client";
import { toPhotoFilters } from "@/lib/archive-filters";
import { memberFetch } from "@/lib/member-fetch";

// The first page of each tab's list, as its screen asks for it when it opens. A tap asks in the same words, so that the screen finds
// the answer there or on its way, and does not ask again.

/** The Feed (null) or one batch's page, with no filter on. */
export const firstPostsOf = (batchYear: number | null) =>
  postsQueryOptions(memberFetch, toPhotoFilters({ batch: batchYear == null ? "" : String(batchYear), decade: "", house: "", occasion: "", schoolNumber: "", cursor: null }));

/** Me: the member's own. */
export const firstOwnPosts = (memberId: string) => myPhotosQueryOptions(memberFetch, memberId, null);
