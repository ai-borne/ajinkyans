import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { copy } from "@/content/copy";
import { captureDate, photoDate } from "./photo-dates.ts";

const startZone = process.env.TZ;
afterEach(() => {
  if (startZone === undefined) delete process.env.TZ;
  else process.env.TZ = startZone;
});

describe("photoDate: when a photograph was taken, in words", () => {
  it("gives day, short month and year", () => {
    assert.equal(photoDate({ captureOn: "1998-06-21" }), `21 ${copy.dates.months[5]} 1998`);
    assert.equal(photoDate({ captureOn: "1998-06-21" }), "21 Jun 1998");
  });

  it("names every month with the content file's short name, and drops a leading zero from the day", () => {
    copy.dates.months.forEach((month, index) => {
      const mm = String(index + 1).padStart(2, "0");
      assert.equal(photoDate({ captureOn: `2001-${mm}-05` }), `5 ${month} 2001`);
    });
    assert.equal(copy.dates.months.length, 12);
  });

  it("gives the same day in Los Angeles and in Kolkata, because the date is read as a calendar date", () => {
    for (const zone of ["America/Los_Angeles", "Asia/Kolkata", "Pacific/Kiritimati", "UTC"]) {
      process.env.TZ = zone;
      assert.equal(photoDate({ captureOn: "1998-06-21" }), "21 Jun 1998", zone);
      assert.equal(photoDate({ captureOn: "2000-01-01" }), "1 Jan 2000", zone);
      assert.equal(photoDate({ captureOn: "1999-12-31" }), "31 Dec 1999", zone);
    }
  });

  it("gives the year alone when only the year is known", () => {
    assert.equal(photoDate({ captureOn: null, captureYear: 1998 }), "1998");
  });

  it("gives 'Undated' when nothing is known", () => {
    assert.equal(photoDate({ captureOn: null }), copy.dates.undated);
    assert.equal(photoDate({ captureOn: undefined, captureYear: null }), copy.dates.undated);
  });

  it("gives 'Undated' for a malformed date, never the raw string", () => {
    for (const bad of ["", "1998", "21/06/1998", "1998-13-01", "1998-00-10", "1998-02-30", "1998-06-21T00:00:00Z", "<b>1998</b>", "abcd-ef-gh"]) {
      assert.equal(photoDate({ captureOn: bad }), copy.dates.undated, bad);
    }
  });

  it("falls back to the year when the date is malformed but the year is known", () => {
    assert.equal(photoDate({ captureOn: "not a date", captureYear: 1975 }), "1975");
  });

  it("ignores a year that is not a whole year", () => {
    for (const year of [Number.NaN, 0, -5, 19.5]) assert.equal(photoDate({ captureOn: null, captureYear: year }), copy.dates.undated, String(year));
  });

  it("knows leap days", () => {
    assert.equal(photoDate({ captureOn: "2000-02-29" }), "29 Feb 2000");
    assert.equal(photoDate({ captureOn: "1900-02-29" }), copy.dates.undated);
  });
});

describe("captureDate: the date in words, or nothing", () => {
  it("is null when nothing is known, so a sentence can say so its own way", () => {
    assert.equal(captureDate({ captureOn: null }), null);
    assert.equal(captureDate({ captureOn: "1998-06-21" }), "21 Jun 1998");
  });
});
