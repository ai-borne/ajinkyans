import { InfoPage } from "@/components/info-page";
import { copy } from "@/content/copy";

export const metadata = { title: copy.privacy.title, description: copy.privacy.metaDescription };

// Public and static: anyone may read it, signed in or not, and it sends no member code.
export default function PrivacyPage() {
  return <InfoPage words={copy.privacy} />;
}
