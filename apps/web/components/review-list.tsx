"use client";

import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { photoAlt } from "@/view-models/photograph-caption";
import { useReportReview } from "@/view-models/use-report-review";
import { heldCaption, useReview } from "@/view-models/use-review";
import { ConfirmRemove } from "./confirm-remove";
import { Button } from "./ui/button";
import { SectionTitle } from "./ui/section-title";

const card = "grid gap-3 rounded-md bg-surface-sunken p-4";
const picture = "max-h-80 w-full rounded-md bg-surface-sunken object-contain";

function Part({ title, lede, children }: { title: string; lede?: string; children: ReactNode }) {
  return (
    <section className="grid gap-grid-2">
      <SectionTitle>{title}</SectionTitle>
      {lede ? <p className="max-w-reading text-text-muted">{lede}</p> : null}
      {children}
    </section>
  );
}

// Held photographs: Allow, or Remove once confirmed. One held by reports is decided under Reports, so its reports close.
function HeldPart({ review }: { review: ReturnType<typeof useReview> }) {
  const body = (() => {
    if (review.loading) return <p>{copy.review.loading}</p>;
    if (review.failed) return <p>{copy.review.failed}</p>;
    if (review.photos.length === 0) return <p>{copy.review.empty}</p>;
    return (
      <ul className="grid gap-6">
        {review.photos.map((photo) => {
          const byReports = review.heldByReports(photo.id);
          const busy = review.busyId === photo.id;
          return (
            <li key={photo.id} className={card}>
              <img src={review.imagesFor(photo).display ?? undefined} alt={photoAlt(photo)} loading="lazy" decoding="async" className={picture} />
              <p className="text-base text-text">{heldCaption(photo)}</p>
              <p className="text-small text-accent">{byReports ? copy.review.heldByReports : copy.review.held}</p>
              {byReports ? (
                <p className="text-base text-text-muted">{copy.review.decideUnderReports}</p>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <Button disabled={busy} type="button" onClick={() => void review.allow(photo.id)}>
                    {copy.review.allow}
                  </Button>
                  <ConfirmRemove
                    asking={review.confirmingRemove === photo.id}
                    busy={busy}
                    onAsk={() => review.askRemove(photo.id)}
                    onConfirm={() => void review.remove(photo.id)}
                    onCancel={review.cancelRemove}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  })();
  return <Part title={copy.review.heldTitle}>{body}</Part>;
}

// Reports: each photograph with its count, reasons and notes, Keep, or Remove once confirmed. No reporter is shown.
function ReportsPart({ reports }: { reports: ReturnType<typeof useReportReview> }) {
  const body = (() => {
    if (reports.loading) return <p>{copy.review.reportsLoading}</p>;
    if (reports.failed) return <p>{copy.review.reportsFailed}</p>;
    if (reports.items.length === 0) return <p>{copy.review.reportsEmpty}</p>;
    return (
      <ul data-reports="" className="grid gap-6">
        {reports.items.map((item) => {
          const busy = reports.busyId === item.photoId;
          return (
            <li key={item.photoId} className={card}>
              {item.image ? (
                <img src={item.image} alt={item.alt} loading="lazy" decoding="async" className={picture} />
              ) : (
                <p className="text-base text-text-muted">{copy.review.unavailable}</p>
              )}
              <p className="text-base font-medium text-text">{item.total}</p>
              {item.held ? <p className="text-small text-accent">{copy.review.held}</p> : null}
              {item.reasons.length > 0 ? (
                <ul aria-label={copy.review.reasonsLabel} className="grid gap-1 text-base text-text">
                  {item.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              ) : null}
              {item.notes.length > 0 ? (
                <ul aria-label={copy.review.notesTitle} className="grid gap-1 text-base text-text-muted">
                  {item.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-wrap gap-3">
                <Button disabled={busy} type="button" onClick={() => void reports.keep(item.photoId)}>
                  {copy.review.keep}
                </Button>
                <ConfirmRemove
                  asking={reports.confirmingRemove === item.photoId}
                  busy={busy}
                  onAsk={() => reports.askRemove(item.photoId)}
                  onConfirm={() => void reports.remove(item.photoId)}
                  onCancel={reports.cancelRemove}
                />
              </div>
            </li>
          );
        })}
      </ul>
    );
  })();
  return (
    <Part title={copy.review.reportsTitle} lede={copy.review.reportsLede}>
      {body}
    </Part>
  );
}

// The admins' Review screen: Held photographs, then Reports. The page checks the role on the server; every decision
// goes through the database's admin-only rules.
export function ReviewList() {
  const review = useReview();
  const reports = useReportReview();
  if (!review.client) return <p>{copy.archive.missingKeys}</p>;
  return (
    <div className="grid gap-grid-4">
      <HeldPart review={review} />
      <ReportsPart reports={reports} />
    </div>
  );
}
