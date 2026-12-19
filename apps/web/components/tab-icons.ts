import { House, Settings, UserRound, Users } from "lucide-react";
import type { MemberTab } from "@/lib/member-nav";

// One icon per tab, shared by the phone's bottom bar and the wide screen's header.
export const tabIcons = { feed: House, batch: Users, me: UserRound, settings: Settings } as const satisfies Record<MemberTab["id"], unknown>;
