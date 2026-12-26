import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { PhotoToolsRoom } from "@/components/photo-tools-room";
import { TopBar } from "@/components/top-bar";
import type { PhotoLayout } from "@/lib/photo-layout";
import { ListMemory } from "./list-memory";
import { laidOut } from "./photo-layout";

export const barMember = { id: "11111111-1111-4111-8111-111111111111", username: "Ravi Patil", passoutYear: 2001 };

/** Draws a screen of photographs under the app's own top bar, where its layout, Filter and Share buttons are. */
export function underTopBar(screen: ReactNode, layout: PhotoLayout = "grid") {
  return laidOut(
    layout,
    <PhotoToolsRoom>
      <TopBar>
        <ListMemory>
          <AppHeader member={barMember} unread={0} />
        </ListMemory>
      </TopBar>
      {screen}
    </PhotoToolsRoom>,
  );
}
