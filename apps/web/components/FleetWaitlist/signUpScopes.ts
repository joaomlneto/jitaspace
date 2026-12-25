import type { ESIScope } from "@jitaspace/esi-metadata";

const READ_FITTINGS: ESIScope = "esi-fittings.read_fittings.v1";
export const READ_SHIP: ESIScope = "esi-location.read_ship_type.v1";
const READ_SKILLS: ESIScope = "esi-skills.read_skills.v1";

/** What a character is asked for to sign up. */
export const SIGN_UP_SCOPES = [READ_FITTINGS, READ_SHIP, READ_SKILLS];
