import { describe, expect, it } from "@jest/globals";

import type { IncursionMessageOptions } from "../messages";
import {
  deployMessage,
  incursionMessage,
  jobFailedMessage,
  killmailScrapeMessage,
  sdeSchemaDriftMessage,
  truncate,
  typeMessage,
} from "../messages";

const REPO = "https://github.com/owner/repo";
const sha = (c: string) => c.repeat(40);

describe("deployMessage", () => {
  it("lists the new commits newest first, linking their pull requests", () => {
    const message = deployMessage({
      siteUrl: "https://www.jita.space",
      repoUrl: REPO,
      commit: sha("b"),
      previousCommit: sha("a"),
      commits: [
        { sha: sha("1"), title: "fix(web): first (#10)" },
        { sha: sha("2"), title: "feat: second" },
      ],
    });
    const description = message.embeds?.[0]?.description ?? "";
    const [newest, oldest] = description.split("\n");
    expect(newest).toBe(
      `[\`2222222\`](${REPO}/commit/${sha("2")}) feat: second`,
    );
    expect(oldest).toBe(
      `[\`1111111\`](${REPO}/commit/${sha("1")}) fix\\(web\\): first ([#10](${REPO}/pull/10))`,
    );
    expect(description).toContain(`${REPO}/compare/${sha("a")}...${sha("b")}`);
  });

  it("names just the commit when there is nothing to compare with", () => {
    const message = deployMessage({
      siteUrl: "https://www.jita.space",
      repoUrl: REPO,
      commit: sha("b"),
    });
    expect(message.embeds?.[0]?.description).toBe(
      `Now serving [\`bbbbbbb\`](${REPO}/commit/${sha("b")}).`,
    );
  });

  it("caps a long list", () => {
    const commits = Array.from({ length: 20 }, (_, i) => ({
      sha: sha(String(i % 10)),
      title: `commit ${i}`,
    }));
    const message = deployMessage({
      siteUrl: "https://www.jita.space",
      repoUrl: REPO,
      commit: sha("b"),
      commits,
    });
    expect(message.embeds?.[0]?.description).toContain("…and 5 more");
  });

  it("counts commits it was not given", () => {
    const message = deployMessage({
      siteUrl: "https://www.jita.space",
      repoUrl: REPO,
      commit: sha("b"),
      commits: [{ sha: sha("c"), title: "newest" }],
      totalCommits: 300,
    });
    expect(message.embeds?.[0]?.description).toContain("…and 299 more");
  });
});

describe("typeMessage", () => {
  const type = (description: string) =>
    typeMessage({
      siteUrl: "https://www.jita.space",
      type: {
        typeId: 587,
        name: "Rifter",
        description,
        group: { name: "Frigate", category: { name: "Ship" } },
      },
    }).embeds?.[0]?.description;

  it("strips tags and keeps line breaks", () => {
    expect(
      type('<b>Fast</b><br>and <font color="#ff00ff00">cheap</font>'),
    ).toBe("Fast\nand cheap");
  });

  it("leaves no tag behind, however they are nested", () => {
    expect(type("<scr<script>ipt>alert(1)</script>")).not.toMatch(/<\w/);
  });

  it("decodes entities once", () => {
    expect(type("Salt &amp; pepper, &lt;3, &#8212; &amp;lt;")).toBe(
      "Salt & pepper, <3, — &lt;",
    );
  });
});

describe("jobFailedMessage", () => {
  it("shows the error in a code block that cannot be closed early", () => {
    const message = jobFailedMessage({
      taskId: "esi-update-alliances",
      runId: "run_1",
      attempt: 1,
      error: new Error("bad ``` input"),
    });
    const embed = message.embeds?.[0];
    expect(embed?.title).toBe("Job failed: esi-update-alliances");
    expect(embed?.description).toBe("```\nError: bad ''' input\n```");
    expect(embed?.fields).toEqual([
      { name: "Run", value: "`run_1`", inline: true },
      { name: "Attempt", value: "1", inline: true },
    ]);
  });
});

describe("killmailScrapeMessage", () => {
  it("includes only the fields that were given", () => {
    const message = killmailScrapeMessage({
      status: "rate_limited",
      summary: "Rate limited.",
      throttledUntil: "2026-01-01T00:00:00.000Z",
      latestSequence: 5n,
    });
    expect(message.embeds?.[0]?.title).toBe("scrapeRecentKills: Rate limited");
    expect(message.embeds?.[0]?.fields).toEqual([
      { name: "Latest cursor", value: "5", inline: true },
      {
        name: "Throttled until",
        value: "2026-01-01T00:00:00.000Z",
        inline: true,
      },
    ]);
  });
});

describe("truncate", () => {
  it("leaves short text alone and marks a cut", () => {
    expect(truncate("abc", 5)).toBe("abc");
    expect(truncate("abcdefgh", 5)).toBe("abcd…");
  });
});

describe("sdeSchemaDriftMessage", () => {
  const options = {
    buildNumber: 3857798,
    snapshotBuildNumber: 3693310,
    addedTables: ["archetypes"],
    removedTables: [],
    changedTables: [
      {
        table: "typeMaterials",
        added: ["randomizedMaterials[].quantityMax: integer/int32"],
        removed: [],
        changed: [{ path: "materials", from: "array", to: "array?" }],
      },
    ],
    changelog: [
      {
        date: "2026-11-13",
        afterBuildNumber: 3693310,
        notes: ["blueprints.blueprintTypeID: removed (was identical to key)."],
      },
    ],
    refreshCommand: "pnpm download-schema",
  };

  it("lists each table's changes and CCP's notes", () => {
    const [embed] = sdeSchemaDriftMessage(options).embeds ?? [];
    expect(embed?.title).toBe("SDE schema changed in build 3857798");
    const description = embed?.description ?? "";
    expect(description).toContain("**New tables:** `archetypes`");
    expect(description).toContain(
      "+ `randomizedMaterials[].quantityMax: integer/int32`",
    );
    expect(description).toContain("~ `materials`: `array` → `array?`");
    expect(description).toContain("*2026-11-13, after build 3693310*");
    expect(embed?.footer?.text).toContain("pnpm download-schema");
  });

  it("counts what it does not list", () => {
    const added = Array.from({ length: 12 }, (_, i) => `field${i}: string`);
    const [embed] =
      sdeSchemaDriftMessage({
        ...options,
        changedTables: [{ table: "types", added, removed: [], changed: [] }],
      }).embeds ?? [];
    expect(embed?.description).toContain("…and 4 more");
  });

  it("lists removed tables and fields, and leaves out an empty changelog", () => {
    const [embed] =
      sdeSchemaDriftMessage({
        ...options,
        addedTables: [],
        removedTables: ["mapPlanets"],
        changedTables: [
          {
            table: "types",
            added: [],
            removed: ["`odd`name: string"],
            changed: [],
          },
        ],
        changelog: [],
      }).embeds ?? [];
    const description = embed?.description ?? "";
    expect(description).toContain("**Removed tables:** `mapPlanets`");
    // A backtick in a name would end the code span early.
    expect(description).toContain("− `'odd'name: string`");
    expect(description).not.toContain("New tables");
    expect(description).not.toContain("changelog");
  });

  it("counts the changelog notes it does not list", () => {
    const notes = Array.from({ length: 10 }, (_, i) => `note ${i}`);
    const [embed] =
      sdeSchemaDriftMessage({
        ...options,
        changelog: [{ date: "2026-11-13", afterBuildNumber: 1, notes }],
      }).embeds ?? [];
    const description = embed?.description ?? "";
    expect(description).toContain("• note 7");
    expect(description).not.toContain("• note 8");
    expect(description).toContain("…and 2 more");
  });
});

describe("incursionMessage", () => {
  const options = (
    overrides: Partial<IncursionMessageOptions> = {},
  ): IncursionMessageOptions => ({
    siteUrl: "https://www.jita.space",
    change: { kind: "spawned" },
    observedAt: new Date("2026-12-26T12:05:00Z"),
    incursion: {
      constellationId: 20000197,
      constellationName: "Ihilakken",
      regionId: 10000016,
      regionName: "Lonetrek",
      stagingSolarSystemId: 30001354,
      stagingSolarSystemName: "Kaaputenen",
      stagingSecurityStatus: 0.62,
      factionId: 500019,
      factionName: "Sansha's Nation",
      state: "established",
      influence: 0.374,
      hasBoss: false,
      infestedSolarSystemCount: 6,
    },
    ...overrides,
  });
  const field = (message: ReturnType<typeof incursionMessage>, name: string) =>
    message.embeds?.[0]?.fields?.find((f) => f.name === name)?.value;

  it("names the place, faction and state, linking the constellation", () => {
    const message = incursionMessage(options());
    const embed = message.embeds?.[0];
    expect(embed?.title).toBe("Incursion spawned: Ihilakken");
    expect(embed?.url).toBe("https://www.jita.space/constellation/20000197");
    expect(embed?.timestamp).toBe("2026-12-26T12:05:00.000Z");
    expect(embed?.description).toContain(
      "[All incursions](https://www.jita.space/incursions)",
    );
    expect(field(message, "Region")).toBe(
      "[Lonetrek](https://www.jita.space/region/10000016)",
    );
    expect(field(message, "Staging system")).toBe(
      "[Kaaputenen](https://www.jita.space/system/30001354) (0.6, High-Sec)",
    );
    expect(field(message, "Faction")).toBe("Sansha's Nation");
    expect(field(message, "State")).toBe("Established");
    expect(field(message, "Influence")).toBe("37%");
    expect(field(message, "Infested systems")).toBe("6");
  });

  it("falls back to ids for names it was not given", () => {
    const base = options().incursion;
    const message = incursionMessage(
      options({
        incursion: {
          ...base,
          constellationName: undefined,
          regionId: undefined,
          stagingSolarSystemName: undefined,
          stagingSecurityStatus: undefined,
          factionName: undefined,
        },
      }),
    );
    expect(message.embeds?.[0]?.title).toBe(
      "Incursion spawned: Constellation 20000197",
    );
    expect(field(message, "Region")).toBeUndefined();
    expect(field(message, "Staging system")).toBe(
      "[System 30001354](https://www.jita.space/system/30001354)",
    );
    expect(field(message, "Faction")).toBe("Faction 500019");
  });

  it("escapes markdown in names", () => {
    const base = options().incursion;
    const message = incursionMessage(
      options({
        incursion: {
          ...base,
          stagingSolarSystemName: "6E-578",
          stagingSecurityStatus: -0.2,
        },
      }),
    );
    expect(field(message, "Staging system")).toBe(
      "[6E\\-578](https://www.jita.space/system/30001354) (0.0, Null-Sec)",
    );
  });

  it("leads with a state change and lists what changed", () => {
    const base = options().incursion;
    const message = incursionMessage(
      options({
        change: {
          kind: "updated",
          previousState: "established",
          bossAppeared: true,
        },
        incursion: { ...base, state: "mobilizing", hasBoss: true },
      }),
    );
    const embed = message.embeds?.[0];
    expect(embed?.title).toBe("Incursion mobilizing: Ihilakken");
    expect(embed?.description).toContain("State: Established → Mobilizing");
    expect(embed?.description).toContain("The boss site has spawned.");
  });

  it.each([
    [{ kind: "ended" } as const, "Incursion ended: Ihilakken"],
    [
      { kind: "updated", bossAppeared: true } as const,
      "Incursion boss spawned: Ihilakken",
    ],
    [
      { kind: "updated", bossDisappeared: true } as const,
      "Incursion boss gone: Ihilakken",
    ],
    [
      { kind: "updated", resumed: true } as const,
      "Incursion is back: Ihilakken",
    ],
    [{ kind: "updated" } as const, "Incursion updated: Ihilakken"],
  ])("titles %j", (change, title) => {
    expect(incursionMessage(options({ change })).embeds?.[0]?.title).toBe(
      title,
    );
  });
});
