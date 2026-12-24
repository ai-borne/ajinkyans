import { removePhoto } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { removalRoute } from "@/lib/removal-route";

// One photograph: admins only, says the database.
export const POST = removalRoute(removePhoto, apiErrors.cannotRemove);
