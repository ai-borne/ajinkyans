import type { CoreClient } from "./queries";
import { readCaptainReview } from "./access";

// The one way the app reads the captain review setting: the database's own function, the same one its guard calls.
// Any failure reads as off, so captains never get the power by accident.
export async function fetchCaptainReview(client: Pick<CoreClient, "rpc">): Promise<boolean> {
  try {
    const { data, error } = await client.rpc("captain_review_enabled");
    return readCaptainReview(error ? null : data);
  } catch {
    return false;
  }
}
