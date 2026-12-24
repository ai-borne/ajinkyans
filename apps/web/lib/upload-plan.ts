import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import type { UploadDetails } from "./upload-form-data";

/** The post one photograph says it is in, as it is sent. */
export type PostFields = { postKey: string; position: string };

/**
 * Which post each chosen photograph goes in. One upload is one post: its key is made once, when the member first sends, and kept
 * for every retry, so photographs that failed join the ones already added. A place in the post, once given, stays that photograph's.
 * Words changed before a retry are a new post's, since a post's words are said once, and so is whatever would not fit.
 */
export function createUploadPlan(makeKey: () => string) {
  let key: string | null = null;
  let words = "";
  const places = new Map<string, number>();

  return {
    // At the start of each attempt: what is about to be sent, in the order the member chose.
    begin(details: UploadDetails, ids: readonly string[]) {
      const asked = JSON.stringify(details);
      const fits = () => places.size + ids.filter((id) => !places.has(id)).length <= MAX_PHOTOS_PER_POST;
      if (key === null || asked !== words || !fits()) {
        key = makeKey();
        words = asked;
        places.clear();
      }
      for (const id of ids) if (!places.has(id)) places.set(id, places.size);
    },
    fieldsFor(id: string): PostFields {
      const place = places.get(id);
      if (key === null || place === undefined) throw new Error("A photograph is sent only after its attempt began");
      return { postKey: key, position: String(place) };
    },
    clear() {
      key = null;
      places.clear();
    },
  };
}
