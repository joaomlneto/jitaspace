import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { LinkState } from "~/lib/fleet/directLinks";
import type { FleetShareEntry, PilotInfo, SharedFit } from "~/lib/fleet/share";
import type { FleetSyncError } from "~/lib/fleet/syncClient";
import { MAX_POSTED_FITS } from "~/lib/fleet/share";

/**
 * How pilots' pages reach each other. `relay` goes through our server and works
 * from any network; `direct` connects the browsers to each other.
 */
export type FleetTransport = "relay" | "direct";

/** The parts of a pilot's info they can share or keep to themselves. */
export type PilotField = "online" | "ship" | "location" | "fitChecks";

export interface PostedFit {
  fleetId: number;
  characterId: number;
  fit: SharedFit;
}

interface FleetSettings {
  /**
   * The fleet the user agreed to share with. A fleet id rather than a flag, so
   * agreeing once does not share with every later fleet and its boss.
   */
  sharingFleetId: number | null;
  audience: PilotInfo["audience"];
  fields: Record<PilotField, boolean>;
  /** For a boss who shares: pass the fleet's structure on to its members. */
  shareRoster: boolean;
  transport: FleetTransport;
  postedFits: PostedFit[];
  setSharing: (fleetId: number | null) => void;
  setAudience: (audience: PilotInfo["audience"]) => void;
  setField: (field: PilotField, shared: boolean) => void;
  setShareRoster: (shareRoster: boolean) => void;
  setTransport: (transport: FleetTransport) => void;
  postFit: (posted: PostedFit) => void;
  withdrawFit: (characterId: number, fitId: string) => void;
}

export const useFleetSettings = create<FleetSettings>()(
  persist(
    (set) => ({
      sharingFleetId: null,
      audience: "leaders",
      fields: { online: true, ship: true, location: true, fitChecks: true },
      shareRoster: true,
      transport: "relay",
      postedFits: [],
      setSharing: (sharingFleetId) => set({ sharingFleetId }),
      setAudience: (audience) => set({ audience }),
      setField: (field, shared) =>
        set((state) => ({ fields: { ...state.fields, [field]: shared } })),
      setShareRoster: (shareRoster) => set({ shareRoster }),
      setTransport: (transport) => set({ transport }),
      postFit: (posted) =>
        set((state) => {
          // Fits posted in earlier fleets go: they were for those fleets.
          const others = state.postedFits.filter(
            (other) =>
              other.fleetId === posted.fleetId &&
              !(
                other.characterId === posted.characterId &&
                other.fit.id === posted.fit.id
              ),
          );
          const mine = others.filter(
            (other) => other.characterId === posted.characterId,
          );
          if (mine.length >= MAX_POSTED_FITS) return state;
          return { postedFits: [...others, posted] };
        }),
      withdrawFit: (characterId, fitId) =>
        set((state) => ({
          postedFits: state.postedFits.filter(
            (posted) =>
              posted.characterId !== characterId || posted.fit.id !== fitId,
          ),
        })),
    }),
    {
      name: "jitaspace.fleet",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/** What one of the user's characters last heard from the fleet. */
export interface CharacterExchange {
  /**
   * The character's own info as this page knows it, shared or not. It is what
   * the user sees about themself; what leaves the page is decided separately.
   */
  pilot?: PilotInfo;
  entries: FleetShareEntry[];
  links: { characterId: number; state: LinkState }[];
  error: FleetSyncError | null;
}

interface FleetSession {
  statuses: Record<number, PilotInfo["status"]>;
  exchanges: Record<number, CharacterExchange>;
  setStatus: (characterId: number, status: PilotInfo["status"]) => void;
  setExchange: (
    characterId: number,
    exchange: Partial<CharacterExchange>,
  ) => void;
  clearExchange: (characterId: number) => void;
}

const EMPTY_EXCHANGE: CharacterExchange = {
  entries: [],
  links: [],
  error: null,
};

/** The live state of this page. Not persisted. */
export const useFleetSession = create<FleetSession>()((set) => ({
  statuses: {},
  exchanges: {},
  setStatus: (characterId, status) =>
    set((state) => ({
      statuses: { ...state.statuses, [characterId]: status },
    })),
  setExchange: (characterId, exchange) =>
    set((state) => ({
      exchanges: {
        ...state.exchanges,
        [characterId]: {
          ...EMPTY_EXCHANGE,
          ...state.exchanges[characterId],
          ...exchange,
        },
      },
    })),
  clearExchange: (characterId) =>
    set((state) => {
      const { [characterId]: _gone, ...exchanges } = state.exchanges;
      return { exchanges };
    }),
}));
