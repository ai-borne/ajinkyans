import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mayFetchAhead } from "./connection.ts";
import { webConnection, type ConnectionNavigator } from "./connection-web.ts";

const said = (nav: ConnectionNavigator | null) => webConnection(nav, null).now();
const ahead = (nav: ConnectionNavigator | null) => mayFetchAhead(said(nav));

describe("what the browser says of its connection", () => {
  it("reports offline, data-saver and slow, each on its own", () => {
    assert.deepEqual(said({ onLine: false }), { offline: true, savesData: false, slow: false });
    assert.deepEqual(said({ onLine: true, connection: { saveData: true, effectiveType: "4g" } }), { offline: false, savesData: true, slow: false });
    assert.deepEqual(said({ onLine: true, connection: { saveData: false, effectiveType: "2g" } }), { offline: false, savesData: false, slow: true });
  });

  it("lets the next page load early on a good connection, and on a device that cannot say, as an iPhone cannot", () => {
    assert.equal(ahead({ onLine: true, connection: { saveData: false, effectiveType: "4g" } }), true);
    assert.equal(ahead({ onLine: true }), true);
    assert.equal(ahead({ onLine: true, connection: { effectiveType: "a-later-kind" } }), true);
  });

  // The browser goes by the time a round trip takes, and the site is far from India. A Pixel 9 on good Wi-Fi was called "3g".
  it("lets it load early on what the browser calls 3g, which is most often a good line a long way from the server", () => {
    assert.equal(ahead({ onLine: true, connection: { saveData: false, effectiveType: "3g" } }), true);
  });

  it("does not when the member is offline, saving data or on a slow line, or where there is no browser at all", () => {
    assert.equal(ahead({ onLine: false, connection: { effectiveType: "4g" } }), false);
    assert.equal(ahead({ onLine: true, connection: { saveData: true, effectiveType: "4g" } }), false);
    for (const effectiveType of ["slow-2g", "2g"]) assert.equal(ahead({ onLine: true, connection: { effectiveType } }), false, effectiveType);
    assert.equal(ahead(null), false);
  });

  it("can be watched where there is no page, as on the server, and says nothing", () => {
    assert.doesNotThrow(() => webConnection(null, null).watch(() => assert.fail())());
  });
});
