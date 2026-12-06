import { canDeletePhoto } from "./photo-access";
import { createSupabaseServer } from "./http";

export async function loadPhoto(id: string, viewer: { id: string; role: string }) {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data: photo } = await supabase.from("photos").select("*").eq("id", id).maybeSingle();
  if (!photo) return null;
  const [{ data: uploader }, { data: tags }, { data: captainRows }] = await Promise.all([
    supabase.from("profiles").select("username, school_number, passout_year").eq("id", photo.uploader_id).maybeSingle(),
    supabase.from("photo_tags").select("school_number").eq("photo_id", id),
    supabase.from("batch_captains").select("passout_year").eq("profile_id", viewer.id),
  ]);
  return {
    photo,
    uploader,
    tags: tags ?? [],
    canDelete: canDeletePhoto({
      role: viewer.role,
      captainYears: (captainRows ?? []).map((row) => row.passout_year),
      batchYear: photo.batch_year,
      uploaderPassoutYear: uploader?.passout_year ?? null,
    }),
  };
}
