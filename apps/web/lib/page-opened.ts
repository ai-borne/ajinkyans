/**
 * When this page was opened, by the device's own clock. Whatever came with the page was read after that, so counting its age
 * from here never makes it look fresher than it is, and the server's clock, which may differ, is not needed.
 */
export const pageOpenedAt = (): number => performance.timeOrigin;
