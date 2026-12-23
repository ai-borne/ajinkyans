import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { openFromServer } from "@/screen-test/open-from-server";
import { FirstScreen } from "./first-screen";

function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>pressed {count}</button>;
}

describe("FirstScreen", () => {
  it("shows the screen the first answer drew, and not the page a second time", () => {
    openFromServer(<FirstScreen screen={<p>drawn by the server</p>}>the page</FirstScreen>);
    expect(screen.getByText("drawn by the server")).toBeInTheDocument();
    expect(screen.queryByText("the page")).not.toBeInTheDocument();
  });

  it("keeps it, with whatever the member has done on it, when the server is asked again and draws none", async () => {
    const { rerender } = openFromServer(<FirstScreen screen={<Counter />}>the page</FirstScreen>);
    await userEvent.click(screen.getByRole("button"));
    act(() => rerender(<FirstScreen screen={null}>the page</FirstScreen>));
    expect(screen.getByRole("button")).toHaveTextContent("pressed 1");
    expect(screen.queryByText("the page")).not.toBeInTheDocument();
  });

  it("shows the page when the first answer drew nothing", () => {
    openFromServer(<FirstScreen screen={null}>the page</FirstScreen>);
    expect(screen.getByText("the page")).toBeInTheDocument();
  });

  // The browser's Back can put a whole page's first answer on the screen again, long after it was read. Somebody may have
  // been blocked, or a photograph removed, in between.
  it("leaves it to the page when the member comes back later and the browser still holds the first answer", () => {
    render(<FirstScreen screen={<p>drawn by the server</p>}>the page</FirstScreen>);
    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(screen.queryByText("drawn by the server")).not.toBeInTheDocument();
  });
});
