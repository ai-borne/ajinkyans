import { copy } from "@/content/copy";

type HomePoint = { readonly title: string; readonly body: string };

export type HomeScreen =
  | {
      readonly mode: "open";
      readonly lines: readonly string[];
      readonly button: string;
    }
  | {
      readonly mode: "vouching";
      readonly lede: string;
      readonly points: readonly HomePoint[];
      readonly button: string;
    };

export function homeScreen(vouchingEnabled: boolean): HomeScreen {
  const button = copy.login.continue;
  if (vouchingEnabled) return { mode: "vouching", lede: copy.home.lede, points: copy.home.points, button };
  return { mode: "open", lines: copy.home.lines, button };
}
