import { describe, expect, it } from "@jest/globals";

import {
  deployMessage,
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
    refreshCommand: "pnpm sde:schema-snapshot",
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
    expect(embed?.footer?.text).toContain("pnpm sde:schema-snapshot");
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
