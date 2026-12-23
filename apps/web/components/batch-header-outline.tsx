"use client";

import { useBatchTitle } from "@/view-models/use-batch-title";
import { ArchiveHeaderOutline } from "./archive-header";

export function BatchHeaderOutline() {
  return <ArchiveHeaderOutline title={useBatchTitle()} />;
}
