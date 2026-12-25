import { describe, expect, it } from "@jest/globals";

import {
  matchesSkillFilter,
  toSkillGroups,
  toSkillRows,
  totalSkillPoints,
  toTrainingQueue,
} from "~/components/Skills/skills";
import { skillPointsAt } from "~/lib/skillTraining";
import {
  CATALOG,
  GUNNERY,
  HIDDEN,
  HOUR,
  NAVIGATION,
  NOW,
  queued,
  skill,
  SMALL_HYBRID,
} from "./skillsFixtures";

const EMPTY = toTrainingQueue([], NOW);
const rowOf = (rows: ReturnType<typeof toSkillRows>, typeId: number) => {
  const row = rows.find((candidate) => candidate.typeId === typeId);
  if (!row) throw new Error(`no row for ${typeId}`);
  return row;
};

describe("skillPointsAt", () => {
  it.each([
    [0, 1, 0],
    [1, 1, 250],
    [2, 1, 1415],
    [5, 1, 256000],
    [5, 3, 768000],
    [5, null, null],
  ])("level %p at rank %p is %p", (level, rank, points) => {
    expect(skillPointsAt(level, rank)).toBe(points);
  });
});

describe("toTrainingQueue", () => {
  it("splits what finished from what is left, in queue order", () => {
    const queue = toTrainingQueue(
      [
        queued({ queue_position: 2, startsIn: 1, endsIn: 5 }),
        queued({ queue_position: 0, startsIn: -9, endsIn: -1 }),
        queued({ queue_position: 1, startsIn: -1, endsIn: 1 }),
      ],
      NOW,
    );
    expect(queue.finished.map((entry) => entry.position)).toEqual([0]);
    expect(queue.entries.map((entry) => entry.position)).toEqual([1, 2]);
    expect(queue.training?.position).toBe(1);
    expect(queue.isPaused).toBe(false);
    expect(queue.end).toBe(NOW + 5 * HOUR);
  });

  it("counts progress from the start of the level, not of the training", () => {
    // Half the level was trained earlier; half of the rest has trained since.
    const { training } = toTrainingQueue(
      [
        queued({
          level_start_sp: 0,
          training_start_sp: 500,
          level_end_sp: 1000,
          startsIn: -1,
          endsIn: 1,
        }),
      ],
      NOW,
    );
    expect(training).toMatchObject({
      progress: 0.75,
      currentSp: 750,
      remainingSp: 250,
      remainingMs: HOUR,
    });
  });

  it("counts a waiting entry's own time, not the wait before it", () => {
    const queue = toTrainingQueue([queued({ startsIn: 10, endsIn: 13 })], NOW);
    expect(queue.entries[0]?.remainingMs).toBe(3 * HOUR);
    expect(queue.entries[0]?.progress).toBe(0);
    expect(queue.training).toBeUndefined();
  });

  it("is paused when entries wait without dates", () => {
    const queue = toTrainingQueue([queued()], NOW);
    expect(queue.isPaused).toBe(true);
    expect(queue.training).toBeUndefined();
    expect(queue.end).toBeUndefined();
    expect(queue.entries[0]?.remainingMs).toBeUndefined();
  });

  it("copes with entries that carry no skill points", () => {
    const [entry] = toTrainingQueue(
      [
        queued({
          level_start_sp: undefined,
          training_start_sp: undefined,
          level_end_sp: undefined,
          startsIn: -1,
          endsIn: 3,
        }),
      ],
      NOW,
    ).entries;
    expect(entry).toMatchObject({ progress: 0.25, remainingSp: 0 });
    expect(entry?.currentSp).toBeUndefined();
  });

  it("is neither training nor paused when empty", () => {
    expect(EMPTY).toMatchObject({ entries: [], finished: [], isPaused: false });
  });
});

describe("toSkillRows", () => {
  it("lists every published skill, trained or not", () => {
    const rows = toSkillRows(CATALOG, [skill(GUNNERY, 5, 256000)], EMPTY);
    expect(rows.map((row) => row.typeId)).toEqual([
      GUNNERY,
      SMALL_HYBRID,
      NAVIGATION,
    ]);
    expect(rowOf(rows, GUNNERY)).toMatchObject({
      isInjected: true,
      level: 5,
      skillPoints: 256000,
      maxSkillPoints: 256000,
    });
    expect(rowOf(rows, NAVIGATION)).toMatchObject({
      isInjected: false,
      level: 0,
      skillPoints: 0,
    });
  });

  it("keeps an unpublished skill the character has", () => {
    const rows = toSkillRows(CATALOG, [skill(HIDDEN, 1, 250)], EMPTY);
    expect(rowOf(rows, HIDDEN).level).toBe(1);
  });

  it("counts levels finished since the last login, and points gained now", () => {
    const skills = [skill(GUNNERY, 2, 1415), skill(SMALL_HYBRID, 3, 16000)];
    const queue = toTrainingQueue(
      [
        queued({
          skill_id: GUNNERY,
          finished_level: 3,
          level_start_sp: 1415,
          training_start_sp: 1415,
          level_end_sp: 8000,
          startsIn: -3,
          endsIn: -1,
        }),
        queued({ queue_position: 1, startsIn: -1, endsIn: 1 }),
        queued({
          queue_position: 2,
          finished_level: 5,
          startsIn: 1,
          endsIn: 9,
        }),
      ],
      NOW,
    );
    const rows = toSkillRows(CATALOG, skills, queue);
    expect(rowOf(rows, GUNNERY)).toMatchObject({
      level: 3,
      activeLevel: 3,
      skillPoints: 8000,
      isTraining: false,
    });
    expect(rowOf(rows, GUNNERY).queuedLevel).toBeUndefined();
    expect(rowOf(rows, SMALL_HYBRID)).toMatchObject({
      level: 3,
      skillPoints: 53255,
      queuedLevel: 5,
      isTraining: true,
    });
    // ESI's total plus the 6,585 and 37,255 points trained since.
    expect(totalSkillPoints(1_000_000, skills, rows)).toBe(1_043_840);
  });

  it("keeps the level an Alpha clone can use apart from the trained one", () => {
    const rows = toSkillRows(CATALOG, [skill(GUNNERY, 5, 256000, 3)], EMPTY);
    expect(rowOf(rows, GUNNERY)).toMatchObject({ level: 5, activeLevel: 3 });
  });
});

describe("filters and groups", () => {
  const rows = toSkillRows(
    CATALOG,
    [skill(GUNNERY, 5, 256000), skill(SMALL_HYBRID, 3, 16000)],
    toTrainingQueue([queued({ startsIn: -1, endsIn: 1 })], NOW),
  );

  it.each([
    ["all", [GUNNERY, SMALL_HYBRID, NAVIGATION]],
    ["trained", [GUNNERY, SMALL_HYBRID]],
    ["maxed", [GUNNERY]],
    ["queued", [SMALL_HYBRID]],
    ["untrained", [NAVIGATION]],
  ] as const)("%s", (filter, typeIds) => {
    expect(
      rows
        .filter((row) => matchesSkillFilter(row, filter))
        .map((row) => row.typeId),
    ).toEqual(typeIds);
  });

  it("totals each group", () => {
    expect(toSkillGroups(rows)).toEqual([
      {
        groupId: 255,
        name: "Gunnery Skills",
        skills: 2,
        trained: 2,
        skillPoints: 256000 + 53255,
        maxSkillPoints: 768000,
        isTraining: true,
      },
      {
        groupId: 275,
        name: "Navigation Skills",
        skills: 1,
        trained: 0,
        skillPoints: 0,
        maxSkillPoints: 256000,
        isTraining: false,
      },
    ]);
  });
});
