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
  SystemActivitySnapshot,
  SystemActivityStore,
} from "../helpers/systemActivity";
import {
  importEveRefSystemActivity,
  parseSystemActivity,
  readSystemActivity,
  recordEsiSystemActivity,
} from "../helpers/systemActivity";

// Generated with Python's bz2/lzma/tarfile. FILE is one /universe/system_jumps
// response (Jita 5 jumps, Amarr 2); ERROR an ESI error EVE Ref archived
// instead. TAR holds, out of order: 01:25:01 as .json.bz2 (Jita 7), 00:25:02
// as .json (FILE's content), 02:25:02 as an HTML error page, and a README.
const FILE =
  "QlpoOTFBWSZTWQVj/eoAABTbgEAAUAR+0AAKhnJOKiAASEqnpPUDBMg0yaBKmkNNNDIDCPRVHgnkxLmhB322EBBy54xYRSTNw4bUsVPSZQsIWPxw8eaiiGgohwvi3F3JFOFCQBWP96g=";
const ERROR =
  "QlpoOTFBWSZTWSiGxbEAABQbgFAAABAEACqntiogACKDIxNGEFMJpoDTEYmGZ1TI6PotKk71KHWEAgBBzw5M/d+LuSKcKEgUQ2LYgA==";
const TAR =
  "/Td6WFoAAATm1rRGAgAhARYAAAB0L+Wj4Cf/AVddADmeSq5m9+V3rauXXQhKvUj69q4SVF+Y4dHQ74/oxrk0SK4uAVtfJ/TA8EBuJ2nvdIydLk3s8CMGgxCjXlsoskjrxNVsLsv04I5QVUPafue9Mup2id9iSkI9r3orA8umIAnMKsOZdtogIkiVRSyMbTtxAW5mfheliDL71b0ktBcC41RiVpoChynvxDy6nlqlanvGuxSTRkCJg9ie52QiGi8kL7dGBNg3YZ2hAnPJgGOYgi8JhZn0qagPL9sylZTIFDKWLUiwnhjg+d15AqdubnzzLXWi8RDHACwzzvEj40deeZUPq3AbUryee/RGIvxpXTwV5Vhs8WPbO1Q1NGgLmAvOW96K28YDyHM6omvzXt7hlSN71ciMy3kSBnjsgiUx5wm3hGfoD9kbXkNkndjHt6s40RQuR989+ZpW7k4YfHSlpzuPbtyF/WhpuGhwuBeiikC6cxyngwAAALR2AXSJZbHvAAHzAoBQAACBdHarscRn+wIAAAAABFla";

const HISTORY = "https://data.everef.net/system-jumps/history";
const t = (iso: string) => new Date(`${iso}Z`);
const FAR = Number.MAX_SAFE_INTEGER;

// A store and database that keep everything in memory.
let stored: SystemActivitySnapshot[];
let imports: Map<string, string | null>;
const store: SystemActivityStore = {
  archive: "system-jumps",
  read: readSystemActivity(getUniverseSystemJumpsQueryResponseSchema, [
    (entry) => entry.ship_jumps,
  ]),
  snapshots: (_db, after, upTo) =>
    Promise.resolve(
      stored.filter((s) => s.observedAt > after && s.observedAt <= upTo),
    ),
  insert: (_tx, snapshot) => {
    if (!stored.some((s) => +s.observedAt === +snapshot.observedAt)) {
      stored.push(snapshot);
    }
    return Promise.resolve();
  },
};
const prisma = {
  $transaction: (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  eveRefArchiveImport: {
    findMany: () =>
      Promise.resolve([...imports].map(([url, etag]) => ({ url, etag }))),
    upsert: ({ create }: { create: { url: string; etag: string | null } }) => {
      imports.set(create.url, create.etag);
      return Promise.resolve({});
    },
  },
} as unknown as Db;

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
  imports = new Map();
});
afterEach(() => {
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

describe("parseSystemActivity", () => {
  const at = t("2026-12-10T10:52:21");

  it("turns a response into columns", () => {
    expect(
      parseSystemActivity(
        {
          ...store,
          read: readSystemActivity(getUniverseSystemKillsQueryResponseSchema, [
            (entry) => entry.ship_kills,
            (entry) => entry.npc_kills,
          ]),
        },
        [
          { system_id: 30000142, ship_kills: 3, npc_kills: 0, pod_kills: 1 },
          { system_id: 30002187, ship_kills: 0, npc_kills: 40, pod_kills: 0 },
        ],
        at,
        "esi",
      ),
    ).toEqual({
      observedAt: at,
      source: "esi",
      systemIds: [30000142, 30002187],
      counts: [
        [3, 0],
        [0, 40],
      ],
    });
  });

  it("refuses anything that is not a full response", () => {
    expect(parseSystemActivity(store, { error: "x" }, at, "esi")).toBeNull();
    expect(
      parseSystemActivity(store, [{ system_id: 30000142 }], at, "esi"),
    ).toBeNull();
    expect(
      parseSystemActivity(
        store,
        [{ system_id: "30000142", ship_jumps: 1 }],
        at,
        "esi",
      ),
    ).toBeNull();
  });
});

describe("recordEsiSystemActivity", () => {
  const snapshot = (iso: string): SystemActivitySnapshot => ({
    observedAt: t(iso),
    source: "esi",
    systemIds: [30000142],
    counts: [[5]],
  });

  it("stores a reading once per cache window", async () => {
    await expect(
      recordEsiSystemActivity(prisma, store, snapshot("2026-12-10T10:52:21")),
    ).resolves.toBe(true);
    await expect(
      recordEsiSystemActivity(prisma, store, snapshot("2026-12-10T10:52:21")),
    ).resolves.toBe(false);
    await expect(
      recordEsiSystemActivity(prisma, store, snapshot("2026-12-10T11:52:20")),
    ).resolves.toBe(true);
    expect(stored).toHaveLength(2);
  });
});

describe("importEveRefSystemActivity", () => {
  const day = {
    "system-jumps-2026-12-10_00-44-05.json.bz2": FILE,
    "system-jumps-2026-12-10_01-44-04.json.bz2": FILE,
    "system-jumps-2026-12-10_02-44-05.json.bz2": ERROR,
  };

  it("imports the day directories, then the yearly tarballs", async () => {
    route = archive(day);
    await expect(
      importEveRefSystemActivity(prisma, store, FAR),
    ).resolves.toEqual({ imported: 4, archivedErrors: 2, remaining: 0 });

    // Two files under an hour apart are still two readings.
    expect(stored.map((s) => s.observedAt.toISOString())).toEqual([
      "2026-12-10T00:44:05.000Z",
      "2026-12-10T01:44:04.000Z",
      "2019-01-01T01:25:01.000Z",
      "2019-01-01T00:25:02.000Z",
    ]);
    expect(stored[0]).toMatchObject({
      source: "everef",
      systemIds: [30000142, 30002187],
      counts: [[5, 2]],
    });
    // The .json.bz2 entry of the tarball.
    expect(stored[2]).toMatchObject({ systemIds: [30000142], counts: [[7]] });
    expect(imports).toEqual(
      new Map([
        [`${HISTORY}/2026/d/index.json`, null],
        [`${HISTORY}/2019.tar.xz`, "t1"],
      ]),
    );
  });

  it("asks for nothing it has imported, on the next run", async () => {
    route = archive(day);
    await importEveRefSystemActivity(prisma, store, FAR);
    fetchMock.mockClear();
    await expect(
      importEveRefSystemActivity(prisma, store, FAR),
    ).resolves.toEqual({ imported: 0, archivedErrors: 0, remaining: 0 });
    expect(requested()).toEqual([
      `${HISTORY}/index.json`,
      `${HISTORY}/2026/index.json`,
    ]);
  });

  it("reads a tarball again when its etag changes, storing only what is new", async () => {
    route = archive(day);
    await importEveRefSystemActivity(prisma, store, FAR);
    imports.set(`${HISTORY}/2019.tar.xz`, "t0");
    stored = stored.filter((s) => +s.observedAt !== +t("2019-01-01T00:25:02"));
    await expect(
      importEveRefSystemActivity(prisma, store, FAR),
    ).resolves.toMatchObject({ imported: 1 });
    expect(imports.get(`${HISTORY}/2019.tar.xz`)).toBe("t1");
  });

  it("skips the files whose reading ESI already gave us", async () => {
    route = archive(day);
    // Polled at 00:10 and 01:10: the readings the 00:44 and 01:44 files hold.
    stored = [
      {
        observedAt: t("2026-12-10T00:10:00"),
        source: "esi",
        systemIds: [],
        counts: [[]],
      },
      {
        observedAt: t("2026-12-10T01:10:00"),
        source: "esi",
        systemIds: [],
        counts: [[]],
      },
    ];
    imports.set(`${HISTORY}/2019.tar.xz`, "t1");
    await expect(
      importEveRefSystemActivity(prisma, store, FAR),
    ).resolves.toEqual({ imported: 0, archivedErrors: 1, remaining: 0 });
    expect(requested()).not.toContain(
      `${HISTORY}/2026/d/system-jumps-2026-12-10_00-44-05.json.bz2`,
    );
  });

  it("leaves a day open until it can get no more files", async () => {
    route = archive(day);
    imports.set(`${HISTORY}/2019.tar.xz`, "t1");
    jest.spyOn(Date, "now").mockReturnValue(+t("2026-12-11T01:00:00"));
    await importEveRefSystemActivity(prisma, store, FAR);
    expect(stored).toHaveLength(2);
    expect(imports.has(`${HISTORY}/2026/d/index.json`)).toBe(false);
  });

  it("stops at its deadline and reports what is left", async () => {
    route = archive(day);
    const now = Date.now();
    await expect(
      importEveRefSystemActivity(prisma, store, now - 1),
    ).resolves.toEqual({ imported: 0, archivedErrors: 0, remaining: 2 });

    // Out of time inside a part: nothing is recorded as imported.
    let calls = 0;
    jest.spyOn(Date, "now").mockImplementation(() => now + calls++);
    await expect(
      importEveRefSystemActivity(prisma, store, now + 1),
    ).resolves.toEqual({ imported: 1, archivedErrors: 0, remaining: 2 });
    expect(stored).toHaveLength(1);
    expect(imports.size).toBe(0);
  });

  it("does not record a tarball it ran out of time in", async () => {
    route = archive({});
    imports.set(`${HISTORY}/2026/d/index.json`, null);
    const now = Date.now();
    let calls = 0;
    // In time when the part starts, out of it by the first entry.
    jest
      .spyOn(Date, "now")
      .mockImplementation(() => now + (calls++ < 1 ? 0 : 10));
    await expect(
      importEveRefSystemActivity(prisma, store, now + 5),
    ).resolves.toEqual({ imported: 0, archivedErrors: 0, remaining: 1 });
    expect(imports.has(`${HISTORY}/2019.tar.xz`)).toBe(false);
  });
});
