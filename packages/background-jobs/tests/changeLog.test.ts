import { describe, expect, it } from "@jest/globals";

import type { LatestRows } from "../helpers/changeLog";
import { applyReading, keysByValidFrom } from "../helpers/changeLog";

const same = (a: number, b: number) => a === b;

describe("applyReading", () => {
  it("adds a row for a new key, a changed one, and one listed again", () => {
    const latest: LatestRows<string, number> = new Map([
      ["changed", 1],
      ["unchanged", 2],
      ["relisted", null],
    ]);
    const reading = new Map([
      ["new", 5],
      ["changed", 6],
      ["unchanged", 2],
      ["relisted", 7],
    ]);
    expect(applyReading(latest, reading, same)).toEqual([
      { key: "new", values: 5 },
      { key: "changed", values: 6 },
      { key: "relisted", values: 7 },
    ]);
    expect(latest).toEqual(reading);
  });

  it("marks a key the reading no longer lists, once", () => {
    const latest: LatestRows<string, number> = new Map([
      ["listed", 1],
      ["delisted", 2],
      ["gone", null],
    ]);
    const reading = new Map([["listed", 1]]);
    expect(applyReading(latest, reading, same)).toEqual([
      { key: "delisted", values: null },
    ]);
    expect(latest.get("delisted")).toBeNull();
    expect(applyReading(latest, reading, same)).toEqual([]);
  });
});

describe("keysByValidFrom", () => {
  it("groups each key's newest time, newest first, leaving out keys without one", () => {
    const a = new Date("2026-12-01T00:00:00Z");
    const b = new Date("2026-12-02T00:00:00Z");
    expect(
      keysByValidFrom([
        { key: 1, validFrom: a },
        { key: 2, validFrom: b },
        { key: 3, validFrom: new Date(+a) },
        { key: 4, validFrom: null },
      ]),
    ).toEqual([
      { validFrom: b, keys: [2] },
      { validFrom: a, keys: [1, 3] },
    ]);
  });
});
