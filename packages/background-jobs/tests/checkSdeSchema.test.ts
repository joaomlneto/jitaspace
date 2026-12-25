import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { checkSdeSchema as CheckSdeSchema } from "../jobs/scrape/sde/checkSdeSchema";
import type { SdeSchemaSnapshot } from "../jobs/scrape/sde/sdeSchemaDrift";
import snapshotJson from "../jobs/scrape/sde/sdeSchemaSnapshot.json";

// @swc/jest doesn't hoist jest.mock, so the mock fns are declared first and the
// job is imported lazily in beforeAll. `../discord` opens Prisma and the env at
// import, and `../helpers/sdeHttp` would reach the network.
const notifyDiscord =
  jest.fn<(event: string, message: unknown) => Promise<null>>();
const fetchSdeText = jest.fn<(path: string) => Promise<string | null>>();

jest.mock("../discord", () => ({ notifyDiscord }));
jest.mock("../helpers/sdeHttp", () => ({ fetchSdeText }));

let checkSdeSchema: typeof CheckSdeSchema;

beforeAll(async () => {
  ({ checkSdeSchema } = await import("../jobs/scrape/sde/checkSdeSchema"));
});

const snapshot = snapshotJson as SdeSchemaSnapshot;
const RELEASE = "20991231T000000Z";

/**
 * Serves a release whose schemas reproduce `tables` exactly: each flattened
 * path becomes a flat string property, which flattens back to itself.
 */
function serve(
  tables: Record<string, Record<string, string>>,
  changelog: object[] = [],
) {
  const files = new Map<string, string>([
    [
      `${RELEASE}/`,
      JSON.stringify({
        buildNumber: snapshot.buildNumber + 1,
        release: RELEASE,
        tables: Object.fromEntries(Object.keys(tables).map((t) => [t, {}])),
      }),
    ],
    [
      `${RELEASE}/_schemaChangelog.jsonl`,
      changelog.map((entry) => JSON.stringify(entry)).join("\n"),
    ],
  ]);
  for (const [table, shape] of Object.entries(tables)) {
    files.set(
      `${RELEASE}/${table}.schema.json`,
      JSON.stringify({
        type: "object",
        properties: Object.fromEntries(
          Object.keys(shape).map((field) => [field, { type: "string" }]),
        ),
        required: Object.keys(shape),
      }),
    );
  }
  fetchSdeText.mockImplementation((path) =>
    Promise.resolve(files.get(path) ?? null),
  );
}

/** The snapshot's own tables, as the flat stand-ins `serve` produces. */
const flatSnapshotTables = () =>
  Object.fromEntries(
    Object.entries(snapshot.tables).map(([table, shape]) => [
      table,
      Object.fromEntries(Object.keys(shape).map((path) => [path, "string"])),
    ]),
  );

const ctx = (release?: string) =>
  ({
    payload: release ? { release } : {},
    attempt: 1,
    logger: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    },
    send: jest.fn(),
    invoke: jest.fn(),
    run: jest.fn(),
    sleep: jest.fn(),
  }) as unknown as Parameters<typeof checkSdeSchema.handler>[0];

beforeEach(() => {
  notifyDiscord.mockReset();
  notifyDiscord.mockResolvedValue(null);
  fetchSdeText.mockReset();
});

describe("check-sde-schema", () => {
  it("posts the drift to Discord, with CCP's changelog since the snapshot", async () => {
    serve({ brandNewTable: { id: "integer/int32" } }, [
      {
        afterBuildNumber: snapshot.buildNumber,
        date: "2099-12-31",
        tables: [{ table: "brandNewTable", change: "added." }],
      },
    ]);

    const result = await checkSdeSchema.handler(ctx(RELEASE));

    expect(result).toMatchObject({
      drift: true,
      release: RELEASE,
      addedTables: ["brandNewTable"],
      changelog: [{ date: "2099-12-31", notes: ["brandNewTable: added."] }],
    });
    expect(notifyDiscord).toHaveBeenCalledWith(
      "sde-schema-drift",
      expect.objectContaining({ embeds: expect.any(Array) }),
    );
  });

  it("stays quiet when only the snapshot's tables and fields are served", async () => {
    // Signatures differ ("string" for everything), so only compare paths: a
    // stand-in snapshot identical to what is served gives no drift.
    serve(flatSnapshotTables());
    const original = snapshot.tables;
    snapshot.tables = flatSnapshotTables();
    try {
      const result = await checkSdeSchema.handler(ctx(RELEASE));
      expect(result).toMatchObject({ drift: false });
      expect(notifyDiscord).not.toHaveBeenCalled();
    } finally {
      snapshot.tables = original;
    }
  });

  it("skips a release that is no longer served", async () => {
    fetchSdeText.mockResolvedValue(null);
    const context = ctx("20200101T000000Z");

    await expect(checkSdeSchema.handler(context)).resolves.toEqual({
      skipped: true,
      release: "20200101T000000Z",
    });
    expect(context.logger.warn).toHaveBeenCalled();
    expect(notifyDiscord).not.toHaveBeenCalled();
  });

  it("checks the current release when none is given", async () => {
    fetchSdeText.mockResolvedValue(null);

    await checkSdeSchema.handler(ctx());

    expect(fetchSdeText).toHaveBeenCalledWith("latest/");
  });
});
