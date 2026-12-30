import { useUnfinishedSignOut } from "@/view-models/use-unfinished-sign-out";

export type UnfinishedWords = { waiting: string; done: string };

// In the sign-in form, for a member whose sign-out could not be finished everywhere. The words come from the server, so that nobody
// else downloads them.
export function UnfinishedSignOut({ words }: { words: UnfinishedWords }) {
  const done = useUnfinishedSignOut();
  return (
    <p role="status" className="max-w-reading text-base text-text">
      {done ? words.done : words.waiting}
    </p>
  );
}
