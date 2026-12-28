import { z } from "zod";
import { DIAGNOSTIC_AREAS, DIAGNOSTIC_LIMITS, DIAGNOSTIC_STEPS, isAlert } from "./diagnostics";

// What the server takes for an error report. Anybody can send one, signed in or not, so everything has a size. A field that is not here
// is dropped, and cleanDiagnosticEvent then goes over the words in those that are.
const text = z.string().max(DIAGNOSTIC_LIMITS.text);
const place = z.number().int().nonnegative().optional();
const seconds = z.number().positive().finite();
const step = z.enum(DIAGNOSTIC_STEPS);

export const diagnosticEventSchema = z.object({
  event_id: z.string().regex(/^[0-9a-f]{32}$/),
  timestamp: seconds,
  // An error has no type of its own. Everything else Sentry takes, such as a timing or a recording, does.
  type: z.never().optional(),
  platform: z.literal("javascript"),
  level: z.literal("error"),
  release: z.string().regex(/^[\w.@+-]{1,64}$/),
  tags: z.object({
    // An alert is the server's own to send, so one that arrives here is no report.
    area: z.enum(DIAGNOSTIC_AREAS).refine((area) => !isAlert(area)),
    side: z.enum(["browser", "server"]),
    step: step.optional(),
    status: z.number().int().min(100).max(599).optional(),
    code: text.optional(),
    route: text.optional(),
  }),
  exception: z.object({
    values: z
      .array(
        z.object({
          type: text.optional(),
          value: text.optional(),
          stacktrace: z
            .object({ frames: z.array(z.object({ filename: text.optional(), function: text.optional(), lineno: place, colno: place })).max(DIAGNOSTIC_LIMITS.frames).optional() })
            .optional(),
        }),
      )
      .min(1)
      .max(DIAGNOSTIC_LIMITS.errors),
  }),
  breadcrumbs: z.array(z.object({ category: step, timestamp: seconds })).max(DIAGNOSTIC_LIMITS.crumbs).optional(),
});
