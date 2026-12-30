// The band under the header: how an upload is going, and whatever the member may be wondering about, such as no line or photographs that
// wait. The upload sheet says the same of the line. `notSent` is also what sign-out and account deletion say.

const waiting = (count: number) =>
  count === 1 ? "1 photograph is waiting. It will be sent by itself" : `${count} photographs are waiting. They will be sent by themselves`;

export const status = {
  offline: "You are offline.",
  offlineUnsent: (count: number) => `You are offline. ${waiting(count)} when you are back online.`,
  waiting: (count: number) => `${waiting(count)} soon.`,
  // With a button to the sheet, where the check is.
  check: "A quick check is needed to add the rest.",
  adding: (at: number, total: number) => `Adding ${at} of ${total}`,
  // Until every photograph is kept on the phone.
  keepOpen: "Keep the app open.",
  notSent: (count: number) => (count === 1 ? "1 photograph is not sent yet." : `${count} photographs are not sent yet.`),
  show: "Show",
} as const;

// Signing out with photographs that are not sent yet. `status.notSent` says how many, above this.
export const leaving = {
  title: "Sign out?",
  explain: "Wait until they are sent, or sign out now and remove them from this device.",
  wait: "Wait",
  remove: "Sign out and remove them",
} as const;

// On the home and sign-in pages, after a sign-out that the sign-in service did not answer.
export const unfinishedSignOut = {
  waiting: "You are signed out on this device. We could not sign you out on your other devices yet. We try again each time this app is opened here.",
  done: "You are now signed out on all your devices.",
} as const;
