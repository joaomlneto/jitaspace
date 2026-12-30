import type { ESIScope } from "@jitaspace/esi-metadata";

import type { PilotField } from "./fleetStore";

/** What a pilot can share about themself, and the access each part needs. */
export const PILOT_FIELDS: {
  field: PilotField;
  label: string;
  description: string;
  scope: ESIScope;
}[] = [
  {
    field: "online",
    label: "Online status",
    description: "Whether you are logged in to EVE.",
    scope: "esi-location.read_online.v1",
  },
  {
    field: "ship",
    label: "Ship",
    description: "The ship you are in, and its name.",
    scope: "esi-location.read_ship_type.v1",
  },
  {
    field: "location",
    label: "Location",
    description: "The system you are in, and where you are docked.",
    scope: "esi-location.read_location.v1",
  },
  {
    field: "fitChecks",
    label: "Which posted fits you can fly",
    description:
      "Yes or no for each fit, and how many skills are missing. Your skills themselves stay in your browser.",
    scope: "esi-skills.read_skills.v1",
  },
];
