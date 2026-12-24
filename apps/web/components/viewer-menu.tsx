import { Ellipsis, type LucideIcon } from "lucide-react";
import { copy } from "@/content/copy";
import { useMenu } from "@/view-models/use-menu";
import { Button } from "./ui/button";

export type ViewerMenuItem = { label: string; icon: LucideIcon; onSelect: () => void };

// The viewer's ⋯ menu. A press anywhere else closes it and does nothing more.
export function ViewerMenu({ items }: { items: readonly ViewerMenuItem[] }) {
  const { open, buttonRef, menuRef, toggle, close, onKeyDown, choose } = useMenu();
  return (
    <div className="relative">
      <Button ref={buttonRef} type="button" variant="viewer" aria-label={copy.photo.more} aria-haspopup="menu" aria-expanded={open} className="px-0" onClick={toggle}>
        <Ellipsis aria-hidden="true" className="size-6" />
      </Button>
      {open ? (
        <>
          <div data-menu-backdrop="" aria-hidden="true" className="fixed inset-0" onPointerDown={close} />
          <div
            ref={menuRef}
            role="menu"
            aria-label={copy.photo.more}
            onKeyDown={onKeyDown}
            className="absolute top-full right-0 grid min-w-max rounded-md border border-viewer-border bg-viewer-raised p-1"
          >
            {items.map(({ label, icon: Icon, onSelect }) => (
              <Button key={label} type="button" role="menuitem" tabIndex={-1} variant="viewer" className="justify-start" onClick={choose(onSelect)}>
                <Icon aria-hidden="true" className="size-5" />
                {label}
              </Button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
