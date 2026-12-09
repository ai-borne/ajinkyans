import { photoObjectKeys } from "./r2";

export function selectableDisplayPhotos(
  ids: readonly string[],
  rows: readonly { id: string; display_key: string }[],
) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const selected: { id: string; key: string }[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const row = byId.get(id);
    if (!row) continue;
    const key = photoObjectKeys(id).display;
    if (row.display_key !== key) continue;
    selected.push({ id, key });
  }
  return selected;
}

export function glanceDisplayRows(
  ids: readonly string[],
  rows: readonly { id: string; display_key: string; moderation_status: string; deleted_at: string | null }[],
) {
  return selectableDisplayPhotos(
    ids,
    rows.filter((row) => row.moderation_status === "clear" && row.deleted_at == null),
  );
}
