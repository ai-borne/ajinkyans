import { connectionContract } from "../screen-test/connection-contract.ts";
import { fakeLine } from "../screen-test/fake-line.ts";
import { webConnection } from "./connection-web.ts";

connectionContract("the browser's", () => {
  const nav = { onLine: true };
  const told = new Set<unknown>();
  const events = new EventTarget();
  const page = {
    addEventListener: (type: string, listener: () => void) => (told.add(listener), events.addEventListener(type, listener)),
    removeEventListener: (type: string, listener: () => void) => (told.delete(listener), events.removeEventListener(type, listener)),
  };
  const become = (onLine: boolean) => {
    nav.onLine = onLine;
    events.dispatchEvent(new Event(onLine ? "online" : "offline"));
  };
  return { start: () => webConnection(nav, page), goOffline: () => become(false), comeBack: () => become(true), watching: () => told.size };
});

connectionContract("the made-up one in the tests", () => {
  const line = fakeLine();
  return { ...line, start: () => line.connection };
});
