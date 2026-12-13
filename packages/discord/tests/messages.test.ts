import { describe, expect, it } from "@jest/globals";

import {
  deployMessage,
  jobFailedMessage,
  killmailScrapeMessage,
  truncate,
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
