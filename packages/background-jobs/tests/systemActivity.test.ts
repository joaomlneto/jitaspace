import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { Db } from "@jitaspace/db";
import {
  getUniverseSystemJumpsQueryResponseSchema,
  getUniverseSystemKillsQueryResponseSchema,
} from "@jitaspace/esi-client";

import type {
  SystemActivityBulkInsert,
  SystemActivityStore,
} from "../helpers/systemActivity";
import {
  importEveRefSystemActivity,
  keepKnownSystems,
  readSystemActivity,
} from "../helpers/systemActivity";

// Generated with Python's bz2/lzma/tarfile. FILE is one /universe/system_jumps
// response (Jita 5 jumps, Amarr 2), NEXT the next hour's (Jita 6, Amarr 2);
// ERROR an ESI error EVE Ref archived instead. TAR holds, out of order:
// 01:25:01 as .json.bz2 (Jita 7), 00:25:02 as .json (FILE's content),
// 02:25:02 as an HTML error page, and a README.
const FILE =
  "QlpoOTFBWSZTWQVj/eoAABTbgEAAUAR+0AAKhnJOKiAASEqnpPUDBMg0yaBKmkNNNDIDCPRVHgnkxLmhB322EBBy54xYRSTNw4bUsVPSZQsIWPxw8eaiiGgohwvi3F3JFOFCQBWP96g=";
const NEXT =
  "QlpoOTFBWSZTWcpM25QAABTbgEAAUAR90AAKhnJOKiAAUKAAaAAASpqNNMmjRoGJtRrTUEpMRxclFYM2EItli9kk4w3DnSpYqfEyhYQsXHDx5EUQgKILNfPxdyRThQkMpM25QA==";
const ERROR =
  "QlpoOTFBWSZTWSiGxbEAABQbgFAAABAEACqntiogACKDIxNGEFMJpoDTEYmGZ1TI6PotKk71KHWEAgBBzw5M/d+LuSKcKEgUQ2LYgA==";
const TAR =
  "/Td6WFoAAATm1rRGAgAhARYAAAB0L+Wj4Cf/AVddADmeSq5m9+V3rauXXQhKvUj69q4SVF+Y4dHQ74/oxrk0SK4uAVtfJ/TA8EBuJ2nvdIydLk3s8CMGgxCjXlsoskjrxNVsLsv04I5QVUPafue9Mup2id9iSkI9r3orA8umIAnMKsOZdtogIkiVRSyMbTtxAW5mfheliDL71b0ktBcC41RiVpoChynvxDy6nlqlanvGuxSTRkCJg9ie52QiGi8kL7dGBNg3YZ2hAnPJgGOYgi8JhZn0qagPL9sylZTIFDKWLUiwnhjg+d15AqdubnzzLXWi8RDHACwzzvEj40deeZUPq3AbUryee/RGIvxpXTwV5Vhs8WPbO1Q1NGgLmAvOW96K28YDyHM6omvzXt7hlSN71ciMy3kSBnjsgiUx5wm3hGfoD9kbXkNkndjHt6s40RQuR989+ZpW7k4YfHSlpzuPbtyF/WhpuGhwuBeiikC6cxyngwAAALR2AXSJZbHvAAHzAoBQAACBdHarscRn+wIAAAAABFla";

const HISTORY = "https://data.everef.net/system-jumps/history";
const t = (iso: string) => new Date(`${iso}Z`);
const FAR = Number.MAX_SAFE_INTEGER;

interface Row {
  observedAt: Date;
  solarSystemId: number;
  shipJumps: number;
}

const JITA = 30000142;
const AMARR = 30002187;

// A store and database that keep everything in memory.
let stored: Row[];
let solarSystemIds: number[];
const store: SystemActivityStore<Row> = {
  archive: "system-jumps",
  read: readSystemActivity(
    getUniverseSystemJumpsQueryResponseSchema,
    (entry, observedAt) => ({
      observedAt,
      solarSystemId: entry.system_id,
      shipJumps: entry.ship_jumps,
    }),
  ),
  total: (row) => row.shipJumps,
  insert: (_db, rows) => {
    const fresh = rows.filter(
      (row) =>
        !stored.some(
          (s) =>
            +s.observedAt === +row.observedAt &&
            s.solarSystemId === row.solarSystemId,
        ),
    );
    stored.push(...fresh);
    return Promise.resolve({ count: fresh.length });
  },
  readings: (_db, after, upTo) => {
    const readings = new Map<number, { systems: number; total: number }>();
    for (const row of stored) {
      if (row.observedAt <= after || row.observedAt > upTo) continue;
      const reading = readings.get(+row.observedAt) ?? { systems: 0, total: 0 };
      reading.systems++;
      reading.total += row.shipJumps;
      readings.set(+row.observedAt, reading);
    }
    return Promise.resolve(
      [...readings].map(([at, reading]) => ({
        observedAt: new Date(at),
        ...reading,
      })),
    );
  },
};
const bulkInsert: SystemActivityBulkInsert<Row> = async (_tx, rows) =>
  (await store.insert({} as Db, rows)).count;
const prisma = {
  $transaction: (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  solarSystem: {
    findMany: () =>
      Promise.resolve(
        solarSystemIds.map((solarSystemId) => ({ solarSystemId })),
      ),
  },
} as unknown as Db;

/** The times of the stored readings, in the order they were stored. */
const readings = () => [
  ...new Set(stored.map((row) => row.observedAt.toISOString())),
];

type Route = (url: string) => Response | undefined;
let route: Route;
const fetchMock = jest.fn((url: string, _init?: RequestInit) =>
  Promise.resolve(route(url) ?? new Response("not found", { status: 404 })),
);
const json = (body: unknown) => new Response(JSON.stringify(body));
const binary = (base64: string) => new Response(Buffer.from(base64, "base64"));
const requested = () => fetchMock.mock.calls.map(([url]) => url);

/** An archive of one yearly tarball and one day directory of `files`. */
const archive =
  (files: Record<string, string>): Route =>
  (url) => {
    if (url === `${HISTORY}/index.json`) {
      return json({
        files: [
          {
            name: "system-jumps-2019.tar.xz",
            url: `${HISTORY}/2019.tar.xz`,
            etag: "t1",
          },
          { name: "README.md", url: `${HISTORY}/README.md` },
        ],
        directories: [
          { name: "2026", index_url: `${HISTORY}/2026/index.json` },
        ],
      });
    }
    if (url === `${HISTORY}/2026/index.json`) {
      return json({
        directories: [
          { name: "2026-12-10", index_url: `${HISTORY}/2026/d/index.json` },
          { name: "notes", index_url: `${HISTORY}/2026/notes/index.json` },
        ],
      });
    }
    if (url === `${HISTORY}/2026/d/index.json`) {
      return json({
        files: [
          ...Object.keys(files).map((name) => ({
            name,
            url: `${HISTORY}/2026/d/${name}`,
          })),
          { name: "index.html", url: `${HISTORY}/2026/d/index.html` },
        ],
      });
    }
    if (url === `${HISTORY}/2019.tar.xz`) return binary(TAR);
    const file = files[url.slice(`${HISTORY}/2026/d/`.length)];
    return file ? binary(file) : undefined;
  };

const realFetch = global.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  stored = [];
  solarSystemIds = [JITA, AMARR];
});
afterEach(() => {
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

describe("readSystemActivity", () => {
  const at = t("2026-12-10T10:52:21");
  const read = readSystemActivity(
    getUniverseSystemKillsQueryResponseSchema,
    (entry, observedAt) => ({
      observedAt,
      solarSystemId: entry.system_id,
      shipKills: entry.ship_kills,
    }),
  );

  it("makes a row of each entry", () => {
    expect(
      read(
        [
          { system_id: 30000142, ship_kills: 3, npc_kills: 0, pod_kills: 1 },
          { system_id: 30002187, ship_kills: 0, npc_kills: 40, pod_kills: 0 },
        ],
        at,
      ),
    ).toEqual([
      { observedAt: at, solarSystemId: 30000142, shipKills: 3 },
      { observedAt: at, solarSystemId: 30002187, shipKills: 0 },
    ]);
  });

  it("refuses anything that is not a full response", () => {
    expect(read({ error: "x" }, at)).toBeNull();
    expect(read([{ system_id: 30000142 }], at)).toBeNull();
    expect(
      store.read([{ system_id: "30000142", ship_jumps: 1 }], at),
    ).toBeNull();
  });
});

describe("keepKnownSystems", () => {
  it("keeps the rows of known systems and names the rest", () => {
    const at = t("2026-12-10T10:52:21");
    const jita = { observedAt: at, solarSystemId: JITA, shipJumps: 5 };
    const amarr = { observedAt: at, solarSystemId: AMARR, shipJumps: 2 };
    expect(keepKnownSystems([jita, amarr], new Set([JITA]))).toEqual({
      kept: [jita],
      unknown: [AMARR],
    });
  });
});

describe("importEveRefSystemActivity", () => {
  const day = {
    "system-jumps-2026-12-10_00-44-05.json.bz2": FILE,
    "system-jumps-2026-12-10_01-44-04.json.bz2": NEXT,
    "system-jumps-2026-12-10_02-44-05.json.bz2": ERROR,
  };
  const done = {
    skippedRows: 0,
    unknownSystemIds: [],
    after: "2026-12-10",
    remaining: 0,
  };

  it("imports the yearly tarballs, then the day directories", async () => {
    route = archive(day);
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR),
    ).resolves.toEqual({
      imported: 4,
      alreadyHeld: 0,
      archivedErrors: 2,
      ...done,
    });

    // Two files under an hour apart are two readings when they differ.
    expect(readings()).toEqual([
      "2019-01-01T01:25:01.000Z",
      "2019-01-01T00:25:02.000Z",
      "2026-12-10T00:44:05.000Z",
      "2026-12-10T01:44:04.000Z",
    ]);
    // The .json.bz2 entry of the tarball.
    expect(stored[0]).toEqual({
      observedAt: t("2019-01-01T01:25:01"),
      solarSystemId: JITA,
      shipJumps: 7,
    });
    expect(
      stored.filter((row) => +row.observedAt === +t("2026-12-10T00:44:05")),
    ).toEqual([
      {
        observedAt: t("2026-12-10T00:44:05"),
        solarSystemId: JITA,
        shipJumps: 5,
      },
      {
        observedAt: t("2026-12-10T00:44:05"),
        solarSystemId: AMARR,
        shipJumps: 2,
      },
    ]);
  });

  it("carries on after the part `after` names", async () => {
    route = archive(day);
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2019"),
    ).resolves.toMatchObject({ imported: 2, ...done });
    expect(requested()).not.toContain(`${HISTORY}/2019.tar.xz`);
    expect(readings()).toEqual([
      "2026-12-10T00:44:05.000Z",
      "2026-12-10T01:44:04.000Z",
    ]);

    // After the last part: nothing left to fetch or store.
    fetchMock.mockClear();
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2026-12-10"),
    ).resolves.toEqual({
      imported: 0,
      alreadyHeld: 0,
      archivedErrors: 0,
      ...done,
    });
    expect(requested()).toEqual([
      `${HISTORY}/index.json`,
      `${HISTORY}/2026/index.json`,
    ]);
  });

  it("stores nothing twice when a retry repeats its parts", async () => {
    route = archive(day);
    await importEveRefSystemActivity(prisma, store, bulkInsert, FAR);
    const before = stored.length;
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR),
    ).resolves.toEqual({
      imported: 0,
      alreadyHeld: 0,
      // Only the files that hold no reading are read again.
      archivedErrors: 2,
      ...done,
    });
    expect(stored).toHaveLength(before);
  });

  it("stores a reading EVE Ref fetched twice in an hour once", async () => {
    route = archive({
      ...day,
      "system-jumps-2026-12-10_01-44-04.json.bz2": FILE,
    });
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2019"),
    ).resolves.toEqual({
      imported: 1,
      alreadyHeld: 1,
      archivedErrors: 1,
      ...done,
    });
    expect(readings()).toEqual(["2026-12-10T00:44:05.000Z"]);
  });

  it("skips the files whose reading a poll stored in the hour before", async () => {
    route = archive(day);
    // Polled at 00:10 and 01:10: the readings the 00:44 and 01:44 files hold.
    stored = [
      {
        observedAt: t("2026-12-10T00:10:00"),
        solarSystemId: JITA,
        shipJumps: 5,
      },
      {
        observedAt: t("2026-12-10T00:10:00"),
        solarSystemId: AMARR,
        shipJumps: 2,
      },
      {
        observedAt: t("2026-12-10T01:10:00"),
        solarSystemId: JITA,
        shipJumps: 6,
      },
      {
        observedAt: t("2026-12-10T01:10:00"),
        solarSystemId: AMARR,
        shipJumps: 2,
      },
    ];
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2019"),
    ).resolves.toEqual({
      imported: 0,
      alreadyHeld: 2,
      archivedErrors: 1,
      ...done,
    });
    expect(stored).toHaveLength(4);
  });

  it("stores a file whose hour a poll read differently", async () => {
    route = archive(day);
    // Polled at 01:10, the reading the 01:44 file holds; 00:44 holds another.
    stored = [
      {
        observedAt: t("2026-12-10T01:10:00"),
        solarSystemId: JITA,
        shipJumps: 6,
      },
      {
        observedAt: t("2026-12-10T01:10:00"),
        solarSystemId: AMARR,
        shipJumps: 2,
      },
    ];
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2019"),
    ).resolves.toMatchObject({ imported: 1, alreadyHeld: 1 });
    expect(readings()).toEqual([
      "2026-12-10T01:10:00.000Z",
      "2026-12-10T00:44:05.000Z",
    ]);
  });

  it("leaves out the systems the database lacks, and names them", async () => {
    route = archive(day);
    solarSystemIds = [JITA];
    // A poll at 00:10 stored the 00:44 file's reading, less Amarr.
    stored = [
      {
        observedAt: t("2026-12-10T00:10:00"),
        solarSystemId: JITA,
        shipJumps: 5,
      },
    ];
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2019"),
    ).resolves.toEqual({
      imported: 1,
      alreadyHeld: 1,
      archivedErrors: 1,
      skippedRows: 2,
      unknownSystemIds: [AMARR],
      after: "2026-12-10",
      remaining: 0,
    });
    expect(stored).toEqual([
      {
        observedAt: t("2026-12-10T00:10:00"),
        solarSystemId: JITA,
        shipJumps: 5,
      },
      {
        observedAt: t("2026-12-10T01:44:04"),
        solarSystemId: JITA,
        shipJumps: 6,
      },
    ]);
  });

  it("stops at its deadline and reports what is left", async () => {
    route = archive(day);
    const now = Date.now();
    const none = { imported: 0, alreadyHeld: 0, archivedErrors: 0 };
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, now - 1),
    ).resolves.toEqual({
      ...none,
      skippedRows: 0,
      unknownSystemIds: [],
      after: undefined,
      remaining: 2,
    });

    // Out of time inside the first part: it is not done, but what was read
    // before is stored.
    let calls = 0;
    jest.spyOn(Date, "now").mockImplementation(() => now + calls++);
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, now + 1),
    ).resolves.toMatchObject({ imported: 1, after: undefined, remaining: 2 });
    expect(readings()).toHaveLength(1);
  });

  it("names the last part it finished, for the next run to carry on after", async () => {
    route = archive(day);
    const now = Date.now();
    let calls = 0;
    // In time for the whole tarball (a check per part and per entry read),
    // out of it before the day directory.
    jest
      .spyOn(Date, "now")
      .mockImplementation(() => now + (calls++ < 4 ? 0 : 10));
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, now + 5),
    ).resolves.toMatchObject({ imported: 2, after: "2019", remaining: 1 });

    fetchMock.mockClear();
    await expect(
      importEveRefSystemActivity(prisma, store, bulkInsert, FAR, "2019"),
    ).resolves.toMatchObject({ imported: 2, ...done });
    expect(requested()).not.toContain(`${HISTORY}/2019.tar.xz`);
    expect(readings()).toHaveLength(4);
  });
});
