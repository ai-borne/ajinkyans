// The band under the header, and the same words in the upload sheet. Only what the member may be wondering about: no line, or
// photographs that wait. Neither asks anything of them.

const waiting = (count: number) =>
  count === 1 ? "1 photograph is waiting. It will be sent by itself" : `${count} photographs are waiting. They will be sent by themselves`;

export const status = {
  offline: "You are offline.",
  offlineUnsent: (count: number) => `You are offline. ${waiting(count)} when you are back online.`,
  waiting: (count: number) => `${waiting(count)} soon.`,
} as const;
