// Words used in server logs. Kept here so no log wording is scattered through the code.
export const diagnostics = {
  event: "photo_check_failed",
  redacted: "[removed]",
  notAnError: "NotAnError",
  unknownType: "UnknownError",
  noReason: "no reason given",
  maxReasonLength: 200,
  steps: {
    binding: "binding",
    image_type: "image_type",
    ai_call: "ai_call",
    read_result: "read_result",
    save_decision: "save_decision",
    save_quarantine: "save_quarantine",
  },
} as const;
