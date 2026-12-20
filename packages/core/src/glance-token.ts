import { deriveSubjectToken, hashShareToken, shareHashesMatch, shareTokenMatches } from "./share-token";

export type GlanceRecord = {
  hash: string;
  createdBy: string;
  rotatedAt: string | null;
};

// The whole-archive family link. Its token is the shared recipe (share-token.ts) over "maker|rotated time", exactly as
// before Phase 10 moved the recipe there, so links already sent keep working.
export const hashGlanceToken = hashShareToken;
export const glanceHashesMatch = shareHashesMatch;
export const glanceTokenMatches = shareTokenMatches;

function deriveGlanceToken(secret: string, createdBy: string, rotatedAt: string | null): Promise<string> {
  return deriveSubjectToken(secret, `${createdBy}|${rotatedAt ?? ""}`);
}

export async function issueGlanceToken(input: {
  secret: string;
  createdBy: string;
  rotatedAt: string | null;
}): Promise<{ token: string; record: GlanceRecord }> {
  const token = await deriveGlanceToken(input.secret, input.createdBy, input.rotatedAt);
  return {
    token,
    record: {
      hash: await hashGlanceToken(token),
      createdBy: input.createdBy,
      rotatedAt: input.rotatedAt,
    },
  };
}

export function rotateGlanceToken(
  record: GlanceRecord,
  input: { secret: string; rotatedAt: string },
): Promise<{ token: string; record: GlanceRecord }> {
  return issueGlanceToken({ secret: input.secret, createdBy: record.createdBy, rotatedAt: input.rotatedAt });
}
