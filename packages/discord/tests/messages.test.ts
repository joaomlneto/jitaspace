import { describe, expect, it } from "@jest/globals";

import {
  deployMessage,
  describeBuildChanges,
  jobFailedMessage,
  killmailScrapeMessage,
  newBuildMessage,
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

describe("newBuildMessage", () => {
  const SITE = "https://www.jita.space";

  it("links the build's history page and summarises its diff", () => {
    const embed = newBuildMessage({
      siteUrl: SITE,
      server: "tranquility",
      build: {
        build: 3857798,
        date: "2026-12-17",
        summary: { added: 15, modified: 3, removed: 0 },
      },
      recordedAt: "2026-12-17T11:22:25.921Z",
    }).embeds?.[0];
    expect(embed?.title).toBe("New EVE build: 3857798");
    expect(embed?.url).toBe(`${SITE}/history/build/3857798`);
    expect(embed?.description).toContain(
      "18 changes to the static data: 15 added, 3 modified.",
    );
    expect(embed?.description).toContain(
      `[See what changed](${SITE}/history/build/3857798)`,
    );
    expect(embed?.fields).toEqual([
      { name: "Server", value: "Tranquility", inline: true },
      { name: "Released", value: "2026-12-17", inline: true },
    ]);
    expect(embed?.timestamp).toBe("2026-12-17T11:22:25.921Z");
  });

  it("lists the earlier builds that arrived since the last post", () => {
    const description =
      newBuildMessage({
        siteUrl: SITE,
        server: "tranquility",
        build: { build: 3, date: null, summary: null },
        earlier: [
          { build: 2, date: "2026-12-02", summary: null },
          {
            build: 1,
            date: null,
            summary: { added: 0, modified: 0, removed: 1 },
          },
        ],
      }).embeds?.[0]?.description ?? "";
    expect(description).toContain(
      "Also new since the last announcement (2 builds):",
    );
    expect(description).toContain(`[2](${SITE}/history/build/2) — 2026-12-02`);
    expect(description).toContain(
      `[1](${SITE}/history/build/1) — 1 change to the static data: 1 removed.`,
    );
  });

  it("leaves out what it does not know", () => {
    const embed = newBuildMessage({
      siteUrl: SITE,
      server: "tranquility",
      build: { build: 9, date: null, summary: null },
    }).embeds?.[0];
    expect(embed?.description).toBe(
      `[See what changed](${SITE}/history/build/9)`,
    );
    expect(embed?.fields).toHaveLength(1);
    expect(embed?.timestamp).toBeUndefined();
  });
});

describe("describeBuildChanges", () => {
  it("says so when a build changed no static data", () => {
    expect(describeBuildChanges({ added: 0, modified: 0, removed: 0 })).toBe(
      "No changes to the static data.",
    );
  });

  it("groups digits and pluralises", () => {
    expect(describeBuildChanges({ added: 1234, modified: 1, removed: 0 })).toBe(
      "1,235 changes to the static data: 1,234 added, 1 modified.",
    );
  });
});
