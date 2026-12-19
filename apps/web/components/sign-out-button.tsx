import { cn } from "@/lib/utils";

// Signing out is a POST to the auth route, never a link, so a page or an image elsewhere cannot sign anyone out.
export function SignOutButton({ label, className }: { label: string; className?: string }) {
  return (
    <form action="/auth/sign-out" method="post">
      <button className={cn("inline-flex min-h-touch items-center text-base text-action", className)} type="submit">
        {label}
      </button>
    </form>
  );
}
