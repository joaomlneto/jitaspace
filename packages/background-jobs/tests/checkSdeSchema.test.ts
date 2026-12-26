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
const notifyDiscordOnce =
  jest.fn<
    (
      key: string,
      quietSeconds: number,
      event: string,
      message: unknown,
    ) => Promise<void>
  >();
const fetchSdeText = jest.fn<(path: string) => Promise<string | null>>();
const sleep = jest.fn<(name: string, duration: unknown) => Promise<void>>();

jest.mock("../discord", () => ({ notifyDiscordOnce }));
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
  const index = JSON.stringify({
    buildNumber: 101,
    release: RELEASE,
    tables: { types: {} },
  });
  const files: Record<string, string> = {
    "latest/": index,
    [`${RELEASE}/`]: index,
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

/** `RELEASE` is not out yet: the current release is an earlier one. */
function serveOnlyAnOlderRelease() {
  const index = JSON.stringify({
    buildNumber: 100,
    release: "20991201T000000Z",
    tables: {},
  });
  fetchSdeText.mockImplementation((path) =>
    Promise.resolve(path === "latest/" ? index : null),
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
    sleep,
  }) as unknown as Parameters<typeof checkSdeSchema.handler>[0];

beforeEach(() => {
  notifyDiscordOnce.mockReset();
  notifyDiscordOnce.mockResolvedValue(undefined);
  fetchSdeText.mockReset();
  sleep.mockReset().mockResolvedValue(undefined);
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
    // Keyed by build, so re-running a failed ingest does not post it again.
    expect(notifyDiscordOnce).toHaveBeenCalledWith(
      "sde-schema-drift:101:100",
      expect.any(Number),
      "sde-schema-drift",
      expect.objectContaining({ embeds: expect.any(Array) }),
    );
  });

  it("stays quiet when the release's schemas match openapi.json", async () => {
    serve({ typeID: { type: "integer" } });

    await expect(checkSdeSchema.handler(ctx(RELEASE))).resolves.toMatchObject({
      drift: false,
    });
    expect(notifyDiscordOnce).not.toHaveBeenCalled();
  });

  it("skips a release that newer ones have replaced", async () => {
    serve({});
    const context = ctx("20200101T000000Z");

    await expect(checkSdeSchema.handler(context)).resolves.toEqual({
      skipped: true,
      release: "20200101T000000Z",
    });
    expect(context.logger.warn).toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
    expect(notifyDiscordOnce).not.toHaveBeenCalled();
  });

  it("waits for a release that is not out yet", async () => {
    serveOnlyAnOlderRelease();
    const context = ctx(RELEASE);
    sleep.mockImplementation(() => {
      serve({ typeID: { type: "integer" } });
      return Promise.resolve();
    });

    await expect(checkSdeSchema.handler(context)).resolves.toMatchObject({
      drift: false,
      release: RELEASE,
    });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("asks again when the release comes out between two requests", async () => {
    serve({ typeID: { type: "integer" } });
    // The first request for the release is still a 404; `latest` is already it.
    fetchSdeText.mockResolvedValueOnce(null);

    await expect(checkSdeSchema.handler(ctx(RELEASE))).resolves.toMatchObject({
      drift: false,
      release: RELEASE,
    });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("fails when the release does not come out", async () => {
    serveOnlyAnOlderRelease();
    const context = ctx(RELEASE);

    await expect(checkSdeSchema.handler(context)).rejects.toThrow(
      `has not published ${RELEASE}`,
    );
    expect(sleep).toHaveBeenCalledTimes(12);
  });

  it("checks the current release when none is given", async () => {
    serve({ typeID: { type: "integer" } });

    await expect(checkSdeSchema.handler(ctx())).resolves.toMatchObject({
      drift: false,
      release: RELEASE,
    });
  });

  it("fails when there is no current release at all", async () => {
    fetchSdeText.mockResolvedValue(null);

    await expect(checkSdeSchema.handler(ctx())).rejects.toThrow(
      "serves no current release",
    );
  });
});
