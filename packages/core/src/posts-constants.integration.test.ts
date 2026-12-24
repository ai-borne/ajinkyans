import { describe, expect, it } from "vitest";
import { DB_ERROR_CODES, MAX_PHOTOS_PER_POST, OCCASION_NOTE_MAX, PHOTO_PAGE_SIZE, POST_FIRST_PHOTOS, UPLOAD_BURST_LIMIT, UPLOAD_BURST_WINDOW_MINUTES } from "./constants";
import { postsUp } from "./posts-fixture";

// The migration cannot read constants.ts, so it repeats these numbers. A change to one without the other fails here.
describe("the posts migration's numbers", () => {
  const sql = postsUp();
  it.each([
    ["the most photographs a post holds, as they are added", `>= ${MAX_PHOTOS_PER_POST} then`],
    ["and among the ones already there", `w.place + 1 < ${MAX_PHOTOS_PER_POST}`],
    ["what a post that is full answers", `errcode = '${DB_ERROR_CODES.postFull}'`],
    ["the longest caption", `char_length(caption) <= ${OCCASION_NOTE_MAX}`],
    ["the most posts on a page", `p_limit > ${PHOTO_PAGE_SIZE}`],
    ["how many photographs a post brings to a list", `seen.place <= ${POST_FIRST_PHOTOS}`],
    ["how many posts a member may start at once", `>= ${UPLOAD_BURST_LIMIT} then`],
    ["and how soon", `interval '${UPLOAD_BURST_WINDOW_MINUTES} minutes') >= ${UPLOAD_BURST_LIMIT}`],
  ])("%s", (_, words) => {
    expect(sql).toContain(words);
  });
});
