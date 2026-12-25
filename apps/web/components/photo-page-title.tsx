import { PageTitle } from "./ui/page-title";

// The title of the Feed, a Batch page or Me. The top bar and the tabs already show where the member is, so it is only heard, and the
// photographs start right under the bar (photo-page-room). Their outlines have it too, so nothing moves when the page arrives.
export function PhotoPageTitle({ children }: { children: string }) {
  return (
    <PageTitle data-photo-page="" className="sr-only">
      {children}
    </PageTitle>
  );
}
