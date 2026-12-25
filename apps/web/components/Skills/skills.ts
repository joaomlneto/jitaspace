import type { CharactersSkillqueueSkill } from "@jitaspace/esi-client";
import type { CharacterSkill } from "@jitaspace/hooks";

import type { CharacterAttribute } from "~/lib/skillTraining";
import { skillPointsAt } from "~/lib/skillTraining";

/** A skill as the SDE describes it, the same for every character. */
export interface SkillCatalogEntry {
  typeId: number;
  name: string;
  published: boolean;
  groupId: number;
  groupName: string;
  /** Training time multiplier; null when the SDE has none. */
  rank: number | null;
  primaryAttribute: CharacterAttribute | null;
  secondaryAttribute: CharacterAttribute | null;
}

/** One entry of the training queue, with its dates as timestamps. */
export interface QueueEntry {
  key: string;
  typeId: number;
  position: number;
  level: number;
  /** Undefined while the queue is paused. */
  start?: number;
  finish?: number;
  /** How long it still has to train; undefined while the queue is paused. */
  remainingMs?: number;
  /** Skill points it still has to gain. */
  remainingSp: number;
  /** Skill points in the skill now: what it had plus what it has gained. */
  currentSp?: number;
  /** How much of the level is trained, 0 to 1. */
  progress: number;
  isTraining: boolean;
}

export interface TrainingQueue {
  /** What is left to train, in order. */
  entries: QueueEntry[];
  /**
   * Entries that have finished. ESI goes on listing them, and leaves them out
   * of the character's skills, until the character next logs in to the game.
   */
  finished: QueueEntry[];
  /** The skill training now, if the queue is running. */
  training?: QueueEntry;
  /** Entries are waiting, but nothing has a finish date. */
  isPaused: boolean;
  /** When the last entry finishes. */
  end?: number;
}

function toQueueEntry(raw: CharactersSkillqueueSkill, now: number): QueueEntry {
  const start = raw.start_date ? Date.parse(raw.start_date) : undefined;
  const finish = raw.finish_date ? Date.parse(raw.finish_date) : undefined;
  const levelStart = raw.level_start_sp ?? 0;
  const levelEnd = raw.level_end_sp ?? levelStart;
  const trainingStart = raw.training_start_sp ?? levelStart;

  // Training is linear between the entry's two dates.
  let elapsed = 0;
  if (start !== undefined && finish !== undefined) {
    elapsed =
      finish > start
        ? Math.min(1, Math.max(0, (now - start) / (finish - start)))
        : Number(now >= finish);
  }
  const currentSp = trainingStart + (levelEnd - trainingStart) * elapsed;
  return {
    key: `${raw.queue_position}:${raw.skill_id}:${raw.finished_level}`,
    typeId: raw.skill_id,
    position: raw.queue_position,
    level: raw.finished_level,
    start,
    finish,
    remainingMs:
      start === undefined || finish === undefined
        ? undefined
        : Math.max(0, finish - Math.max(start, now)),
    remainingSp: Math.max(0, Math.round(levelEnd - currentSp)),
    currentSp:
      raw.training_start_sp === undefined && raw.level_start_sp === undefined
        ? undefined
        : Math.floor(currentSp),
    progress:
      levelEnd > levelStart
        ? Math.min(
            1,
            Math.max(0, (currentSp - levelStart) / (levelEnd - levelStart)),
          )
        : elapsed,
    isTraining:
      start !== undefined &&
      finish !== undefined &&
      start <= now &&
      now < finish,
  };
}

/** Splits ESI's queue into what has finished and what is left at `now`. */
export function toTrainingQueue(
  queue: readonly CharactersSkillqueueSkill[],
  now: number,
): TrainingQueue {
  const all = queue
    .map((entry) => toQueueEntry(entry, now))
    .sort((a, b) => a.position - b.position);
  const isFinished = (entry: QueueEntry) =>
    entry.finish !== undefined && entry.finish <= now;
  const entries = all.filter((entry) => !isFinished(entry));
  return {
    entries,
    finished: all.filter(isFinished),
    training: entries.find((entry) => entry.isTraining),
    isPaused:
      entries.length > 0 &&
      entries.every((entry) => entry.finish === undefined),
    end: entries.at(-1)?.finish,
  };
}

/** Queue entries by skill: one skill can be queued for several levels. */
function byType(entries: readonly QueueEntry[]) {
  const grouped = new Map<number, QueueEntry[]>();
  for (const entry of entries) {
    grouped.set(entry.typeId, [...(grouped.get(entry.typeId) ?? []), entry]);
  }
  return grouped;
}

/** A skill, and how far one character has trained it. */
export interface SkillRow extends SkillCatalogEntry {
  /** Whether the character has the skill at all, trained or not. */
  isInjected: boolean;
  level: number;
  /** Lower than `level` when an Alpha clone cannot use all of it. */
  activeLevel: number;
  skillPoints: number;
  /** Skill points at level V; null without a rank. */
  maxSkillPoints: number | null;
  /** The highest level in the queue; undefined when not queued. */
  queuedLevel?: number;
  isTraining: boolean;
}

/**
 * Every published skill, plus any unpublished one the character still has,
 * with the character's progress in each. The queue counts too: levels finished
 * since the last login, and the points gained so far in the skill training now,
 * neither of which ESI's skill list shows yet.
 */
export function toSkillRows(
  catalog: readonly SkillCatalogEntry[],
  skills: readonly CharacterSkill[],
  queue: TrainingQueue,
): SkillRow[] {
  const skillsById = new Map(skills.map((skill) => [skill.skill_id, skill]));
  const finishedById = byType(queue.finished);
  const queuedById = byType(queue.entries);

  return catalog.flatMap((entry) => {
    const skill = skillsById.get(entry.typeId);
    if (!entry.published && !skill) return [];
    const finished = finishedById.get(entry.typeId) ?? [];
    const queued = queuedById.get(entry.typeId) ?? [];
    const training = queued.find((item) => item.isTraining);

    const esiLevel = skill?.trained_skill_level ?? 0;
    const level = Math.max(esiLevel, ...finished.map((item) => item.level));
    const progressed = [...finished, ...(training ? [training] : [])];
    return [
      {
        ...entry,
        isInjected: skill !== undefined,
        level,
        // A level gained since the last login is taken to be usable.
        activeLevel:
          level > esiLevel ? level : (skill?.active_skill_level ?? 0),
        skillPoints: Math.max(
          skill?.skillpoints_in_skill ?? 0,
          ...progressed.map((item) => item.currentSp ?? 0),
        ),
        maxSkillPoints: skillPointsAt(5, entry.rank),
        queuedLevel:
          queued.length > 0
            ? Math.max(...queued.map((item) => item.level))
            : undefined,
        isTraining: training !== undefined,
      },
    ];
  });
}

/** What the page shows of the skills: everything, or one kind. */
export const SKILL_FILTERS = [
  "all",
  "trained",
  "maxed",
  "queued",
  "untrained",
] as const;
export type SkillFilter = (typeof SKILL_FILTERS)[number];

export const SKILL_FILTER_LABELS: Record<SkillFilter, string> = {
  all: "All",
  trained: "Trained",
  maxed: "Level V",
  queued: "In queue",
  untrained: "Not trained",
};

export function matchesSkillFilter(row: SkillRow, filter: SkillFilter) {
  switch (filter) {
    case "trained":
      return row.level > 0;
    case "maxed":
      return row.level === 5;
    case "queued":
      return row.queuedLevel !== undefined;
    case "untrained":
      return row.level === 0;
    default:
      return true;
  }
}

export interface SkillGroupSummary {
  groupId: number;
  name: string;
  skills: number;
  trained: number;
  skillPoints: number;
  maxSkillPoints: number;
  /** Whether a skill of the group is training now. */
  isTraining: boolean;
}

/** Totals per skill group, in name order. */
export function toSkillGroups(rows: readonly SkillRow[]): SkillGroupSummary[] {
  const groups = new Map<number, SkillGroupSummary>();
  for (const row of rows) {
    const group = groups.get(row.groupId) ?? {
      groupId: row.groupId,
      name: row.groupName,
      skills: 0,
      trained: 0,
      skillPoints: 0,
      maxSkillPoints: 0,
      isTraining: false,
    };
    group.skills += 1;
    group.trained += row.level > 0 ? 1 : 0;
    group.skillPoints += row.skillPoints;
    group.maxSkillPoints += row.maxSkillPoints ?? 0;
    group.isTraining ||= row.isTraining;
    groups.set(row.groupId, group);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The character's total skill points now: ESI's total, which stops at the last
 * login, plus what the queue has trained since.
 */
export function totalSkillPoints(
  esiTotal: number,
  skills: readonly CharacterSkill[],
  rows: readonly SkillRow[],
): number {
  const esiPoints = new Map(
    skills.map((skill) => [skill.skill_id, skill.skillpoints_in_skill]),
  );
  return rows.reduce(
    (total, row) => total + row.skillPoints - (esiPoints.get(row.typeId) ?? 0),
    esiTotal,
  );
}
