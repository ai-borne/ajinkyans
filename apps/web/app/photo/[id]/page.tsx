import Link from "next/link";
import { notFound } from "next/navigation";
import { OCCASIONS, PHOTO_HOUSES, labelFor } from "@ajinkyans/core";
import { DeletePhotoButton, TagForm } from "@/components/photo-actions";
import { PhotoFrame } from "@/components/photo-frame";
import { createSupabaseServer } from "@/lib/http";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: "Photograph", robots: { index: false, follow: false } };

export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireVouched();
  const supabase = await createSupabaseServer();
  const { data: photo } = await supabase!.from("photos").select("*").eq("id", id).maybeSingle();
  if (!photo) notFound();
  const [{ data: uploader }, { data: tags }, { data: captainRows }] = await Promise.all([
    supabase!.from("profiles").select("username, school_number, passout_year").eq("id", photo.uploader_id).maybeSingle(),
    supabase!.from("photo_tags").select("school_number").eq("photo_id", id),
    supabase!.from("batch_captains").select("passout_year").eq("profile_id", viewer.profile!.id),
  ]);
  const captainYears = new Set((captainRows ?? []).map((row) => row.passout_year));
  const canDelete =
    viewer.profile!.role === "admin" ||
    (photo.batch_year != null && captainYears.has(photo.batch_year)) ||
    (uploader?.passout_year != null && captainYears.has(uploader.passout_year));

  return (
    <main className="grid gap-6">
      <Link href="/archive" className="text-sm text-maroon-800">
        Back to the archive
      </Link>
      <PhotoFrame id={photo.id} variant="master" alt={`School photograph, ${photo.capture_year ?? "undated"}`} />
      <div className="grid gap-1 text-sm">
        <p>Uploaded by {uploader?.username ?? "an alumnus"}, School No. {uploader?.school_number}</p>
        <p>Capture year: {photo.capture_year ?? "undated"}</p>
        <p>Batch: {photo.batch_year ?? "untagged"}</p>
        <p>House: {labelFor(PHOTO_HOUSES, photo.house) || "untagged"}</p>
        <p>Occasion: {labelFor(OCCASIONS, photo.occasion) || "untagged"}{photo.occasion_note ? ` — ${photo.occasion_note}` : ""}</p>
        <p>Tagged school numbers: {(tags ?? []).map((tag) => tag.school_number).join(", ") || "none"}</p>
      </div>
      <TagForm photoId={photo.id} />
      {canDelete ? <DeletePhotoButton photoId={photo.id} /> : null}
    </main>
  );
}
