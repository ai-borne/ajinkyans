// Reporting a photograph (Phase 9). Only the admins ever see a report, and they never see who sent it, so none of these
// words names a reporter. Numbers (the note's limit) are handed in by the view-model from packages/core.
export const report = {
  open: "Report",
  title: "Report this photograph",
  reasonLegend: "What is wrong with it?",
  // One label for each reason the database knows (packages/core REPORT_REASONS); content/report-copy.test.ts checks.
  reasons: {
    not_from_school: "Not from the school",
    offensive: "Offensive or hurtful",
    privacy: "Someone in it would not want it shared",
    other: "Something else",
  },
  noteLabel: "Anything the admins should know (optional)",
  noteHint: (max: number) => `Up to ${max} characters. Only the admins read it.`,
  send: "Send report",
  sending: "Sending…",
  thanks: "Thank you. The admins will look at it. Nobody else is told who reported it.",
  alreadyReported: "You have already reported this photograph. The admins will look at it.",
  dailyLimit: "You have sent as many reports as you can today. Please try again tomorrow.",
  noteTooLong: (max: number) => `Please keep the note to ${max} characters.`,
  failed: "Your report was not sent. Please try again.",
  done: "Done",
} as const;
