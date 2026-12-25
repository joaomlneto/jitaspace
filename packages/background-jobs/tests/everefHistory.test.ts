import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import {
  eachTarXzFile,
  listEveRefHistory,
  parseJsonOrNull,
} from "../helpers/everef";

// A tarball, out of order: 01:25:01 as .json.bz2, 00:25:02 as .json, 02:25:02
// as an HTML error page, and a README. See systemActivity.test.ts.
const TAR =
  "/Td6WFoAAATm1rRGAgAhARYAAAB0L+Wj4Cf/AVddADmeSq5m9+V3rauXXQhKvUj69q4SVF+Y4dHQ74/oxrk0SK4uAVtfJ/TA8EBuJ2nvdIydLk3s8CMGgxCjXlsoskjrxNVsLsv04I5QVUPafue9Mup2id9iSkI9r3orA8umIAnMKsOZdtogIkiVRSyMbTtxAW5mfheliDL71b0ktBcC41RiVpoChynvxDy6nlqlanvGuxSTRkCJg9ie52QiGi8kL7dGBNg3YZ2hAnPJgGOYgi8JhZn0qagPL9sylZTIFDKWLUiwnhjg+d15AqdubnzzLXWi8RDHACwzzvEj40deeZUPq3AbUryee/RGIvxpXTwV5Vhs8WPbO1Q1NGgLmAvOW96K28YDyHM6omvzXt7hlSN71ciMy3kSBnjsgiUx5wm3hGfoD9kbXkNkndjHt6s40RQuR989+ZpW7k4YfHSlpzuPbtyF/WhpuGhwuBeiikC6cxyngwAAALR2AXSJZbHvAAHzAoBQAACBdHarscRn+wIAAAAABFla";
const DAY = "system-jumps/history/2019/2019-01-01/system-jumps-2019-01-01";

const HISTORY = "https://data.everef.net/markets-prices/history";
const json = (body: unknown) => new Response(JSON.stringify(body));
const fetchMock = jest.fn((url: string, _init?: RequestInit) => {
  if (url === `${HISTORY}/index.json`) {
    return Promise.resolve(
      json({
        files: [
          { name: "markets-prices-2025.tar.xz", url: `${HISTORY}/2025.tar.xz` },
          { name: "README.md", url: `${HISTORY}/README.md` },
        ],
        directories: [
          { name: "2026", index_url: `${HISTORY}/2026/index.json` },
        ],
      }),
    );
  }
  if (url === `${HISTORY}/2026/index.json`) {
    return Promise.resolve(
      json({
        directories: [
          { name: "2026-01-02", index_url: `${HISTORY}/2026/b/index.json` },
          { name: "notes", index_url: `${HISTORY}/2026/notes/index.json` },
          { name: "2026-01-01", index_url: `${HISTORY}/2026/a/index.json` },
        ],
      }),
    );
  }
  return Promise.resolve(new Response("not found", { status: 404 }));
});

const realFetch = global.fetch;
beforeEach(() => {
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = realFetch;
});

describe("listEveRefHistory", () => {
  it("lists the yearly tarballs, then the days, oldest first", async () => {
    await expect(listEveRefHistory("markets-prices")).resolves.toEqual([
      { kind: "year", key: "2025", url: `${HISTORY}/2025.tar.xz` },
      { kind: "day", key: "2026-01-01", url: `${HISTORY}/2026/a/index.json` },
      { kind: "day", key: "2026-01-02", url: `${HISTORY}/2026/b/index.json` },
    ]);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({
      "User-Agent": expect.stringContaining("JitaSpace"),
    });
  });
});

describe("eachTarXzFile", () => {
  it("hands over the files selected, in the tarball's order, decompressed", async () => {
    const read: [string, unknown][] = [];
    await eachTarXzFile(new Response(Buffer.from(TAR, "base64")), (name) =>
      name.endsWith("README.md")
        ? null
        : (content) => {
            read.push([name, parseJsonOrNull(content)]);
            return Promise.resolve();
          },
    );
    expect(read).toEqual([
      [`${DAY}_01-25-01.json.bz2`, [{ ship_jumps: 7, system_id: 30000142 }]],
      [
        `${DAY}_00-25-02.json`,
        [
          { ship_jumps: 5, system_id: 30000142 },
          { ship_jumps: 2, system_id: 30002187 },
        ],
      ],
      [`${DAY}_02-25-02.json`, null],
    ]);
  });

  it("fails on a response without a body", () => {
    expect(() => eachTarXzFile(new Response(null), () => null)).toThrow(
      /empty body/,
    );
  });
});
