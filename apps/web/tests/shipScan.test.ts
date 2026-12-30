import { describe, expect, it } from "@jest/globals";

import { mergeShipScans, parseShipScan, scannedItems } from "~/lib/shipScan";

const parse = (text: string) => {
  const scan = parseShipScan(text);
  if (!scan) throw new Error("not a scan");
  return scan;
};

describe("reading a ship scan", () => {
  it("puts each module in a slot of its own, and charges in the cargo", () => {
    const text =
      "High Power Slots\r\nGun\r\nGun\r\nLauncher\r\nRig Slots\r\nTrimark\r\nCharges\r\nAmmo\r\n";
    expect(scannedItems(parse(text))).toEqual([
      { name: "Gun", flag: "HiSlot0", quantity: 1 },
      { name: "Gun", flag: "HiSlot1", quantity: 1 },
      { name: "Launcher", flag: "HiSlot2", quantity: 1 },
      { name: "Trimark", flag: "RigSlot0", quantity: 1 },
      { name: "Ammo", flag: "Cargo", quantity: 1 },
    ]);
  });

  it("reads a strategic cruiser's subsystems", () => {
    const text = "Sub System Slots\nTengu Core\nLow Power Slots\nDamage Mod";
    expect(scannedItems(parse(text)).map(({ flag }) => flag)).toEqual([
      "LoSlot0",
      "SubSystemSlot0",
    ]);
  });

  it.each(["", "hello", "Gun\nHigh Power Slots\nGun"])("refuses %j", (text) => {
    expect(parseShipScan(text)).toBeNull();
  });
});

describe("merging ship scans", () => {
  const first = parse("High Power Slots\nGun\nGun\nMedium Power Slots\nWeb");
  const second = parse("High Power Slots\nGun\nGun\nGun\nNeut");

  it("counts the most copies any one scan saw", () => {
    expect(mergeShipScans([first, second])).toEqual({
      "high power slots": { Gun: 3, Neut: 1 },
      "medium power slots": { Web: 1 },
    });
  });

  it("leaves the scans as they were, so one can be taken out again", () => {
    mergeShipScans([first, second]);
    expect(mergeShipScans([first])).toEqual(first);
    expect(first["high power slots"]).toEqual({ Gun: 2 });
  });
});
