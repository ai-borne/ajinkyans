import { removePost } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { removalRoute } from "@/lib/removal-route";

// A post with every photograph in it: the member who added it, or an admin, says the database.
export const POST = removalRoute(removePost, apiErrors.cannotRemovePost);
