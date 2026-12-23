import { render, type RenderResult } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";

/** Draws something as a page opened by its address does: first as the server's HTML, which the browser's script then takes over. */
export function openFromServer(ui: ReactNode): RenderResult {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(ui);
  return render(ui, { container, hydrate: true });
}
