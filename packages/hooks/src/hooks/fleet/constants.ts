import type { ESIScope } from "@jitaspace/esi-metadata";

/** The scope every fleet read is gated on. */
export const FLEET_SCOPE: ESIScope = "esi-fleets.read_fleet.v1";

/**
 * How often a live fleet is re-read. ESI caches a fleet's settings, members
 * and wings for 5 seconds. At this rate one page spends about 600 of the
 * 1,800 tokens the `fleet` rate-limit group allows a character every 15
 * minutes (2 tokens per successful request).
 */
export const FLEET_MEMBERS_REFETCH_INTERVAL_MS = 5 * 1000;
export const FLEET_SETTINGS_REFETCH_INTERVAL_MS = 15 * 1000;

/** ESI caches which fleet a character is in for a minute. */
export const CHARACTER_FLEET_REFETCH_INTERVAL_MS = 60 * 1000;
