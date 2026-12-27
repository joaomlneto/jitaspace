import { describe, expect, it } from "@jest/globals";

import type {
  IncursionSnapshot,
  TrackedIncursion,
} from "../helpers/planIncursionUpdates";
import { planIncursionNotifications } from "../helpers/planIncursionNotifications";
import { planIncursionUpdates } from "../helpers/planIncursionUpdates";

const SANSHA = 500019;
const NOW = new Date("2026-10-06T16:15:00Z");
const EARLIER = new Date("2026-10-06T12:00:00Z");

const snapshot = (
  overrides: Partial<IncursionSnapshot> = {},
): IncursionSnapshot => ({
  constellationId: 20000197,
  factionId: SANSHA,
  type: "Incursion",
  stagingSolarSystemId: 30001354,
  state: "established",
  influence: 0.4,
  hasBoss: false,
  infestedSolarSystemIds: [30001350, 30001351, 30001354],
  ...overrides,
});

const tracked = (
  overrides: Partial<TrackedIncursion> = {},
): TrackedIncursion => ({
  ...snapshot(),
  incursionId: 1,
  endedAt: null,
  establishedAt: EARLIER,
  mobilizingAt: null,
  withdrawingAt: null,
  ...overrides,
});

const notify = (
  esiIncursions: IncursionSnapshot[],
  rows: TrackedIncursion[],
  { observedFromStart = true, createdIncursionIds = [100] } = {},
) => {
  const plan = planIncursionUpdates({ esiIncursions, tracked: rows, now: NOW });
  return planIncursionNotifications({
    plan,
    createdIncursionIds: createdIncursionIds.slice(0, plan.created.length),
    observedFromStart,
    constellationOf: (id) =>
      rows.find((row) => row.incursionId === id)?.constellationId,
  });
};

describe("planIncursionNotifications", () => {
  it("announces a spawn seen from its start", () => {
    expect(notify([snapshot()], [])).toEqual([
      { incursionId: 100, change: { kind: "spawned" } },
    ]);
  });

  it("does not announce incursions first seen after a gap as spawns", () => {
    // The first poll after an outage lists every active incursion as new.
    expect(
      notify([snapshot(), snapshot({ constellationId: 20000300 })], [], {
        observedFromStart: false,
        createdIncursionIds: [100, 101],
      }),
    ).toEqual([]);
  });

  it("still announces an end seen after a gap", () => {
    expect(
      notify([snapshot({ constellationId: 20000300 })], [tracked()], {
        observedFromStart: false,
      }),
    ).toEqual([{ incursionId: 1, change: { kind: "ended" } }]);
  });

  it("posts nothing when only influence or systems changed", () => {
    expect(
      notify(
        [
          snapshot({
            influence: 0.9,
            infestedSolarSystemIds: [30001350, 30001354],
            stagingSolarSystemId: 30001350,
          }),
        ],
        [tracked()],
      ),
    ).toEqual([]);
  });

  it("posts a state change, with what else changed alongside it", () => {
    expect(
      notify(
        [snapshot({ state: "mobilizing", hasBoss: true, influence: 1 })],
        [tracked()],
      ),
    ).toEqual([
      {
        incursionId: 1,
        change: {
          kind: "updated",
          previousState: "established",
          bossAppeared: true,
        },
      },
    ]);
  });

  it("posts the boss leaving", () => {
    expect(
      notify([snapshot({ hasBoss: false })], [tracked({ hasBoss: true })]),
    ).toEqual([
      { incursionId: 1, change: { kind: "updated", bossDisappeared: true } },
    ]);
  });

  it("posts a resume, correcting an earlier end", () => {
    const endedAt = new Date(NOW.getTime() - 10 * 60 * 1000);
    expect(notify([snapshot()], [tracked({ endedAt })])).toEqual([
      { incursionId: 1, change: { kind: "updated", resumed: true } },
    ]);
  });

  it("posts nothing for an empty response taken as a failure", () => {
    expect(notify([], [tracked()])).toEqual([]);
  });

  it("does not announce the end of a duplicate row while ESI still lists it", () => {
    expect(
      notify([snapshot()], [tracked(), tracked({ incursionId: 2 })]),
    ).toEqual([]);
  });
});
