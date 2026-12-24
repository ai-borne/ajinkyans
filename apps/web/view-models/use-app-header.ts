"use client";

import { useMemo } from "react";
import { copy } from "@/content/copy";
import { avatar } from "@/lib/avatar";
import { MEMBER_PATHS } from "@/lib/member-nav";

export type AppHeaderMember = { id: string; username: string; passoutYear: number | null };

// The header's bell and avatar, worked out before they are drawn. The badge on the bell is shown only when
// something is unread, and is capped so it stays small; the bell's name says the same count. The avatar is the member's
// initials on their own tone (lib/avatar.ts), linking to Settings.
export function useAppHeader({ member, unread }: { member: AppHeaderMember; unread: number }) {
  return useMemo(() => {
    const face = avatar(member);
    return {
      bell: {
        href: MEMBER_PATHS.notifications,
        label: copy.nav.bell(unread),
        badge: unread > 0 ? copy.nav.badge(unread) : null,
      },
      avatar: {
        href: MEMBER_PATHS.settings,
        label: copy.nav.avatar(face.initials),
        ...face,
      },
    };
  }, [member, unread]);
}
