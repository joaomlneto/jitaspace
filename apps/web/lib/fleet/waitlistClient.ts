import type {
  LeaderAction,
  LeaderWaitlist,
  PilotAction,
  WaitlistEntry,
  WaitlistErrorCode,
  WaitlistSummary,
} from "./waitlist";

const WAITLIST_URL = "/api/fleet/waitlist";

const ERROR_TEXT: Record<WaitlistErrorCode, string> = {
  unauthorized:
    "This character's session has expired. Log in again to continue.",
  "not-found": "This waitlist has been closed.",
  "not-a-leader":
    "EVE says this character no longer leads the fleet. It can take a minute to notice a change.",
  "not-in-a-fleet":
    "EVE says this character is not in the fleet. It can take a minute to notice a change.",
  closed: "The waitlist is not taking new pilots right now.",
  full: "The waitlist is full.",
  changed:
    "The pilot changed their ship or left before this arrived. Take another look.",
  unavailable: "The waitlist could not be reached. Try again in a moment.",
};

export class WaitlistError extends Error {
  constructor(readonly code: WaitlistErrorCode) {
    super(ERROR_TEXT[code]);
  }
}

async function errorCode(response: Response): Promise<WaitlistErrorCode> {
  try {
    const { error } = (await response.json()) as { error?: unknown };
    if (typeof error === "string" && Object.hasOwn(ERROR_TEXT, error)) {
      return error as WaitlistErrorCode;
    }
  } catch {
    // Not one of our own answers.
  }
  return "unavailable";
}

async function ask<T>(url: string, token?: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(
      url,
      body === undefined
        ? undefined
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token ?? ""}`,
            },
            body: JSON.stringify(body),
          },
    );
  } catch {
    throw new WaitlistError("unavailable");
  }
  if (!response.ok) throw new WaitlistError(await errorCode(response));
  return (await response.json()) as T;
}

/** What anyone with the link sees, or `null` once the waitlist is closed. */
export async function fetchSummary(
  code: string,
): Promise<WaitlistSummary | null> {
  try {
    return await ask<WaitlistSummary>(`${WAITLIST_URL}/${code}`);
  } catch (error) {
    if (error instanceof WaitlistError && error.code === "not-found") {
      return null;
    }
    throw error;
  }
}

/** Acts for one pilot, and answers their place on the list, if they have one. */
export const pilotRequest = async (
  code: string,
  token: string,
  action: PilotAction,
) =>
  (
    await ask<{ entry: WaitlistEntry | null }>(
      `${WAITLIST_URL}/${code}`,
      token,
      action,
    )
  ).entry;

/** Acts for one of the fleet's leaders, and answers their fleet's waitlist. */
export const leaderRequest = async (token: string, action: LeaderAction) =>
  (await ask<{ waitlist: LeaderWaitlist | null }>(WAITLIST_URL, token, action))
    .waitlist;
