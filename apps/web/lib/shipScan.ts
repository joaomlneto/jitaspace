/**
 * Ship Scanner results. One scan shows only part of a ship's fitting, a
 * different part each time, so several of them are merged into one.
 */

/** The headings of a scan copied from EVE, and where their modules go. */
const SECTIONS = {
  "high power slots": { flag: "HiSlot", slots: 8 },
  "medium power slots": { flag: "MedSlot", slots: 8 },
  "low power slots": { flag: "LoSlot", slots: 8 },
  "rig slots": { flag: "RigSlot", slots: 3 },
  "sub system slots": { flag: "SubSystemSlot", slots: 4 },
  // A scan does not say what a charge is loaded in.
  charges: { flag: "Cargo", slots: undefined },
} as const;
type Section = keyof typeof SECTIONS;

/** How many of each module were seen, by section and then by name. */
export type ShipScan = Partial<Record<Section, Record<string, number>>>;

const isSection = (text: string): text is Section =>
  Object.hasOwn(SECTIONS, text);

/** Reads a scan as copied from EVE, or `null` when the text is not one. */
export function parseShipScan(text: string): ShipScan | null {
  const scan: ShipScan = {};
  let section: Section | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.toLowerCase();
    if (isSection(heading)) {
      section = heading;
      continue;
    }
    if (!section) return null;
    const modules = (scan[section] ??= {});
    modules[line] = (modules[line] ?? 0) + 1;
  }
  return Object.keys(scan).length > 0 ? scan : null;
}

/**
 * Everything the scans saw between them. Two scans can see the same module, so
 * the most copies seen in any one scan is how many there are known to be.
 */
export function mergeShipScans(scans: readonly ShipScan[]): ShipScan {
  const merged: ShipScan = {};
  for (const scan of scans) {
    for (const section of Object.keys(scan) as Section[]) {
      const modules = (merged[section] ??= {});
      for (const [name, count] of Object.entries(scan[section] ?? {})) {
        modules[name] = Math.max(modules[name] ?? 0, count);
      }
    }
  }
  return merged;
}

export interface ScannedItem {
  name: string;
  flag: string;
  quantity: number;
}

/** A scan as the items of a fitting, each module in a slot of its own. */
export function scannedItems(scan: ShipScan): ScannedItem[] {
  return (Object.keys(SECTIONS) as Section[]).flatMap((section) => {
    const { flag, slots } = SECTIONS[section];
    const modules = Object.entries(scan[section] ?? {});
    if (slots === undefined) {
      return modules.map(([name, quantity]) => ({ name, flag, quantity }));
    }
    return modules
      .flatMap(([name, count]) => Array.from({ length: count }, () => name))
      .slice(0, slots)
      .map((name, slot) => ({ name, flag: `${flag}${slot}`, quantity: 1 }));
  });
}
