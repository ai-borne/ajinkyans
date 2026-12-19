import { fetchTaggedNames } from "@ajinkyans/core";
import { canDeletePhoto } from "./photo-access";
import { createSupabaseServer } from "./http";

// One photograph for its own page, read through the member's own session, so the database's rules decide what comes
// back. The page shows names only: the uploader's name and the tagged members' names, never a school number.
export async function loadPhoto(id: string, role: string) {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data: photo } = await supabase.from("photos").select("*").eq("id", id).maybeSingle();
  if (!photo) return null;
  const [{ data: uploader }, names] = await Promise.all([
    supabase.from("profiles").select("username").eq("id", photo.uploader_id).maybeSingle(),
    fetchTaggedNames(supabase, [id]),
  ]);
  return {
    photo,
    uploaderName: uploader?.username ?? null,
    taggedNames: names.get(id) ?? [],
    canDelete: canDeletePhoto(role),
  };
}
