import { useId, type RefObject } from "react";
import { Image as ImageIcon, Link2, MessageCircle, Users, type LucideIcon } from "lucide-react";
import type { ShareOptionId } from "@/lib/share-targets";
import { ShareStatus } from "./share-status";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

export type ShareSheetOption = { id: ShareOptionId; label: string; note: string; disabled: boolean };

const optionIcons: Record<ShareOptionId, LucideIcon> = {
  "send-photo": ImageIcon,
  "members-link": Link2,
  "family-link": Users,
  "whatsapp-batch": MessageCircle,
};

// The one Share sheet, on the one bottom sheet. Each option is a full-width 44px button named by its label, with a
// note under it saying who can open what is shared. What the options do is in view-models/use-share-sheet.ts.
export function ShareSheet({
  open,
  onClose,
  dialogRef,
  title,
  options,
  message,
  fallbackUrl,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  title: string;
  options: readonly ShareSheetOption[];
  message: string | null;
  fallbackUrl: string | null;
  onChoose: (id: ShareOptionId) => void;
}) {
  const noteId = useId();
  return (
    <Sheet open={open} onClose={onClose} dialogRef={dialogRef} title={title}>
      <ul className="grid gap-grid-2">
        {options.map((option) => {
          const Icon = optionIcons[option.id];
          return (
            <li key={option.id} className="grid gap-grid-1">
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                aria-describedby={`${noteId}-${option.id}`}
                disabled={option.disabled}
                onClick={() => onChoose(option.id)}
              >
                <Icon aria-hidden="true" className="size-5" />
                {option.label}
              </Button>
              <p id={`${noteId}-${option.id}`} className="text-small text-text-muted">
                {option.note}
              </p>
            </li>
          );
        })}
      </ul>
      <ShareStatus message={message} fallbackUrl={fallbackUrl} />
    </Sheet>
  );
}
