import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { checkSdeSchema as CheckSdeSchema } from "../jobs/scrape/sde/checkSdeSchema";

// @swc/jest doesn't hoist jest.mock, so the mock fns are declared first and the
// job is imported lazily in beforeAll. `../discord` opens Prisma and the env at
// import, and `../helpers/sdeHttp` would reach the network.
const notifyDiscord =
  jest.fn<(event: string, message: unknown) => Promise<null>>();
const fetchSdeText = jest.fn<(path: string) => Promise<string | null>>();

jest.mock("../discord", () => ({ notifyDiscord }));
jest.mock("../helpers/sdeHttp", () => ({ fetchSdeText }));
// The baseline: one table with one field, from build 100.
jest.mock("@jitaspace/sde-client/openapi.json", () => ({
  info: { version: "100", "x-sde-release": "20991201T000000Z" },
  paths: {
    "/types/{typeID}.json": {
      get: {
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/TypesRecord" },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      TypesRecord: {
        type: "object",
        properties: { typeID: { type: "integer" } },
        required: ["typeID"],
      },
    },
  },
}));

let checkSdeSchema: typeof CheckSdeSchema;

beforeAll(async () => {
  ({ checkSdeSchema } = await import("../jobs/scrape/sde/checkSdeSchema"));
});

const RELEASE = "20991231T000000Z";

/** Serves a release with one table, `types`, holding `fields`. */
function serve(fields: Record<string, object>, changelog: object[] = []) {
  const files: Record<string, string> = {
    [`${RELEASE}/`]: JSON.stringify({
      buildNumber: 101,
      release: RELEASE,
      tables: { types: {} },
    }),
    [`${RELEASE}/types.schema.json`]: JSON.stringify({
      type: "object",
      properties: fields,
      required: ["typeID"],
    }),
    [`${RELEASE}/_schemaChangelog.jsonl`]: changelog
      .map((entry) => JSON.stringify(entry))
      .join("\n"),
  };
  fetchSdeText.mockImplementation((path) =>
    Promise.resolve(files[path] ?? null),
  );
}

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
  it("posts the drift to Discord, with CCP's changelog since openapi.json's build", async () => {
    serve({ typeID: { type: "integer" }, techLevel: { type: "integer" } }, [
      { afterBuildNumber: 99, date: "2099-12-01", tables: [] },
      {
        afterBuildNumber: 100,
        date: "2099-12-31",
        tables: [
          {
            table: "types",
            fields: [{ field: "techLevel", change: "added field." }],
          },
        ],
      },
    ]);

    const result = await checkSdeSchema.handler(ctx(RELEASE));

    expect(result).toMatchObject({
      drift: true,
      release: RELEASE,
      snapshotBuildNumber: 100,
      changedTables: [
        { table: "types", added: ["techLevel: integer?"], removed: [] },
      ],
      changelog: [
        { date: "2099-12-31", notes: ["types.techLevel: added field."] },
      ],
    });
    expect(notifyDiscord).toHaveBeenCalledWith(
      "sde-schema-drift",
      expect.objectContaining({ embeds: expect.any(Array) }),
    );
  });

  it("stays quiet when the release's schemas match openapi.json", async () => {
    serve({ typeID: { type: "integer" } });

    await expect(checkSdeSchema.handler(ctx(RELEASE))).resolves.toMatchObject({
      drift: false,
    });
    expect(notifyDiscord).not.toHaveBeenCalled();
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
