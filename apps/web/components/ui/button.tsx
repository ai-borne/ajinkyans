import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// Roles only (see app/globals.css). The disabled look is a flat grey with grey text,
// not a faded copy of the enabled look, so it reads as unavailable at a glance.
const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-grid-1 whitespace-nowrap rounded-md px-grid-2 text-base font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-surface disabled:text-disabled-text",
  {
    variants: {
      variant: {
        default: "bg-action text-on-action enabled:hover:bg-action-hover",
        outline: "border border-border bg-surface-raised text-text enabled:hover:bg-surface-sunken",
        ghost: "text-text enabled:hover:bg-surface-sunken",
        // The dark photo viewer. Its own roles, so it never borrows the page's light colours.
        viewer:
          "border border-viewer-border bg-viewer-raised text-on-viewer focus-visible:ring-viewer-focus focus-visible:ring-offset-viewer enabled:hover:bg-viewer-hover disabled:bg-viewer-raised disabled:text-viewer-disabled",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Button({
  className,
  variant,
  asChild = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant }), className)} {...props} />;
}
