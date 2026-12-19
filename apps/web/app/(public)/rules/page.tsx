import { InfoPage } from "@/components/info-page";
import { copy } from "@/content/copy";

export const metadata = { title: copy.rules.title, description: copy.rules.metaDescription };

// Public and static: anyone may read it, signed in or not, and it sends no member code.
export default function RulesPage() {
  return <InfoPage words={copy.rules} />;
}
