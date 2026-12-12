import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import { eachEveRefSnapshot } from "../helpers/everefSnapshots";

// Generated with Python's bz2/lzma/tarfile. FILE is a list of two entries
// (Jita 5, Amarr 2); TAR holds, out of order: 01:25:01 as .json.bz2 (Jita 7),
// 00:25:02 as .json (FILE's content), 02:25:02 as an HTML error page, and a
// README.
const FILE =
  "QlpoOTFBWSZTWQVj/eoAABTbgEAAUAR+0AAKhnJOKiAASEqnpPUDBMg0yaBKmkNNNDIDCPRVHgnkxLmhB322EBBy54xYRSTNw4bUsVPSZQsIWPxw8eaiiGgohwvi3F3JFOFCQBWP96g=";
const TAR =
  "/Td6WFoAAATm1rRGAgAhARYAAAB0L+Wj4Cf/AVddADmeSq5m9+V3rauXXQhKvUj69q4SVF+Y4dHQ74/oxrk0SK4uAVtfJ/TA8EBuJ2nvdIydLk3s8CMGgxCjXlsoskjrxNVsLsv04I5QVUPafue9Mup2id9iSkI9r3orA8umIAnMKsOZdtogIkiVRSyMbTtxAW5mfheliDL71b0ktBcC41RiVpoChynvxDy6nlqlanvGuxSTRkCJg9ie52QiGi8kL7dGBNg3YZ2hAnPJgGOYgi8JhZn0qagPL9sylZTIFDKWLUiwnhjg+d15AqdubnzzLXWi8RDHACwzzvEj40deeZUPq3AbUryee/RGIvxpXTwV5Vhs8WPbO1Q1NGgLmAvOW96K28YDyHM6omvzXt7hlSN71ciMy3kSBnjsgiUx5wm3hGfoD9kbXkNkndjHt6s40RQuR989+ZpW7k4YfHSlpzuPbtyF/WhpuGhwuBeiikC6cxyngwAAALR2AXSJZbHvAAHzAoBQAACBdHarscRn+wIAAAAABFla";

const HISTORY = "https://data.everef.net/things/history";
const t = (iso: string) => new Date(`${iso}Z`);

const fetchMock = jest.fn((url: string, _init?: RequestInit) => {
  const json = (body: unknown) => new Response(JSON.stringify(body));
  const binary = (base64: string) =>
    new Response(Buffer.from(base64, "base64"));
  switch (url) {
    case `${HISTORY}/index.json`:
      return Promise.resolve(
        json({
          files: [
            { name: "things-2019.tar.xz", url: `${HISTORY}/2019.tar.xz` },
            { name: "things-2018.tar.xz", url: `${HISTORY}/2018.tar.xz` },
            { name: "README.md", url: `${HISTORY}/README.md` },
          ],
          directories: [
            { name: "2026", index_url: `${HISTORY}/2026/index.json` },
            { name: "2017", index_url: `${HISTORY}/2017/index.json` },
            { name: "backfills", index_url: `${HISTORY}/b/index.json` },
          ],
        }),
      );
    case `${HISTORY}/2026/index.json`:
      return Promise.resolve(
        json({
          directories: [
            { name: "2026-12-11", index_url: `${HISTORY}/2026/b/index.json` },
            { name: "2026-12-10", index_url: `${HISTORY}/2026/a/index.json` },
            { name: "notes", index_url: `${HISTORY}/2026/notes/index.json` },
          ],
        }),
      );
    case `${HISTORY}/2017/index.json`:
      return Promise.resolve(json({}));
    case `${HISTORY}/2026/a/index.json`:
      return Promise.resolve(
        json({
          files: [
            {
              name: "things-2026-12-10_01-40-05.json.bz2",
              url: `${HISTORY}/a2`,
            },
            {
              name: "things-2026-12-10_00-40-05.json.bz2",
              url: `${HISTORY}/a1`,
            },
            { name: "index.html", url: `${HISTORY}/a.html` },
          ],
        }),
      );
    case `${HISTORY}/2026/b/index.json`:
      return Promise.resolve(
        json({
          files: [
            {
              name: "things-2026-12-11_00-40-05.json.bz2",
              url: `${HISTORY}/b1`,
            },
          ],
        }),
      );
    case `${HISTORY}/2019.tar.xz`:
    case `${HISTORY}/2018.tar.xz`:
      return Promise.resolve(binary(TAR));
    case `${HISTORY}/a1`:
    case `${HISTORY}/a2`:
    case `${HISTORY}/b1`:
      return Promise.resolve(binary(FILE));
    default:
      return Promise.resolve(new Response("not found", { status: 404 }));
  }
});
const requested = () => fetchMock.mock.calls.map(([url]) => url);

const collect = async (after: Date | null, limit = Infinity) => {
  const readings: { at: string; json: unknown }[] = [];
  for await (const snapshot of eachEveRefSnapshot("things", after)) {
    readings.push({
      at: snapshot.fetchedAt.toISOString(),
      json: await snapshot.read(),
    });
    if (readings.length >= limit) break;
  }
  return readings;
};

const realFetch = global.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = realFetch;
});

const JITA_5 = [
  { ship_jumps: 5, system_id: 30000142 },
  { ship_jumps: 2, system_id: 30002187 },
];
const JITA_7 = [{ ship_jumps: 7, system_id: 30000142 }];

describe("eachEveRefSnapshot", () => {
  it("yields the yearly tarballs, then the day directories, oldest first", async () => {
    const readings = await collect(null);
    // The mock serves the same tarball for both years.
    expect(readings).toEqual([
      { at: "2019-01-01T00:25:02.000Z", json: JITA_5 },
      { at: "2019-01-01T01:25:01.000Z", json: JITA_7 },
      { at: "2019-01-01T02:25:02.000Z", json: null },
      { at: "2019-01-01T00:25:02.000Z", json: JITA_5 },
      { at: "2019-01-01T01:25:01.000Z", json: JITA_7 },
      { at: "2019-01-01T02:25:02.000Z", json: null },
      { at: "2026-12-10T00:40:05.000Z", json: JITA_5 },
      { at: "2026-12-10T01:40:05.000Z", json: JITA_5 },
      { at: "2026-12-11T00:40:05.000Z", json: JITA_5 },
    ]);
    expect(requested().slice(0, 3)).toEqual([
      `${HISTORY}/index.json`,
      `${HISTORY}/2018.tar.xz`,
      `${HISTORY}/2019.tar.xz`,
    ]);
  });

  it("starts after a reading inside a tarball", async () => {
    const readings = await collect(t("2019-01-01T00:25:02"), 2);
    expect(readings.map((r) => r.at)).toEqual([
      "2019-01-01T01:25:01.000Z",
      "2019-01-01T02:25:02.000Z",
    ]);
    expect(requested()).not.toContain(`${HISTORY}/2018.tar.xz`);
  });

  it("starts after a reading inside a day, asking for nothing older", async () => {
    const readings = await collect(t("2026-12-10T00:40:05"));
    expect(readings.map((r) => r.at)).toEqual([
      "2026-12-10T01:40:05.000Z",
      "2026-12-11T00:40:05.000Z",
    ]);
    expect(requested()).toEqual([
      `${HISTORY}/index.json`,
      `${HISTORY}/2026/index.json`,
      `${HISTORY}/2026/a/index.json`,
      `${HISTORY}/a2`,
      `${HISTORY}/2026/b/index.json`,
      `${HISTORY}/b1`,
    ]);
  });

  it("downloads a day's file only when it is read", async () => {
    const seen: string[] = [];
    for await (const snapshot of eachEveRefSnapshot(
      "things",
      t("2026-12-10T00:00:00"),
    )) {
      seen.push(snapshot.fetchedAt.toISOString());
    }
    expect(seen).toHaveLength(3);
    expect(requested()).not.toContain(`${HISTORY}/a1`);
  });
});
