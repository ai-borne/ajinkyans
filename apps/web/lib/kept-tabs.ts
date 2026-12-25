/**
 * How long a tab's page is shown again without asking the server for it, in seconds. The page itself holds only who the member is and
 * how it is laid out. Its photographs come from the list in memory (LISTS_FRESH_MS), which is read again behind what is on show, and
 * the database checks every one of those reads. Anything that saves a change calls `router.refresh()`, which drops the kept pages, and
 * signing out loads a new page, which does too. Unused lists are dropped after as long, so keeping the page longer would gain nothing.
 */
export const TAB_KEPT_SECONDS = 5 * 60;
