import { fetchTaggedNames } from "@ajinkyans/core";
import { canDeletePhoto } from "./photo-access";
import { createSupabaseServer } from "./http";

// One photograph for its own page, read through the member's own session, so the database's rules decide what comes
// back. The page shows names only: the uploader's name and the tagged members' names, never a school number.
export async function loadPhoto(id: string, viewer: { id: string; role: string }) {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data: photo } = await supabase.from("photos").select("*").eq("id", id).maybeSingle();
  if (!photo) return null;
  const [{ data: uploader }, names, { data: captainRows }] = await Promise.all([
    supabase.from("profiles").select("username, passout_year").eq("id", photo.uploader_id).maybeSingle(),
    fetchTaggedNames(supabase, [id]),
    supabase.from("batch_captains").select("passout_year").eq("profile_id", viewer.id),
  ]);
  return {
    photo,
    uploaderName: uploader?.username ?? null,
    taggedNames: names.get(id) ?? [],
    canDelete: canDeletePhoto({
      role: viewer.role,
      captainYears: (captainRows ?? []).map((row) => row.passout_year),
      batchYear: photo.batch_year,
      uploaderPassoutYear: uploader?.passout_year ?? null,
    }),
  };
}
