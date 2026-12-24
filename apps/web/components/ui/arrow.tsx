import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// The one arrow for something that opens downwards: a list to choose from, and a line that holds more fields.
export function Arrow({ className }: { className?: string }) {
  return <ChevronDown aria-hidden="true" className={cn("size-5 text-text-muted", className)} />;
}
