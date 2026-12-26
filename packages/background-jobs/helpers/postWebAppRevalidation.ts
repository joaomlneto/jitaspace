import { NonRetriableError } from "../core";
import { JITASPACE_USER_AGENT } from "./refResolution";

/** Where the web app lives when `NEXT_PUBLIC_SITE_URL` is unset — as in the app. */
const DEFAULT_SITE_URL = "https://www.jita.space";

/**
 * POSTs to one of the web app's internal routes (`/api/revalidate/*`,
 * `/api/patch-notes/generate`) with `Authorization: Bearer <CRON_SECRET>`,
 * plus an optional JSON body. Returns the URL it called.
 *
 * Misconfiguration (no secret, a secret the app rejects, or a site URL that is
 * not an absolute URL) throws {@link NonRetriableError}: retrying cannot fix
 * it, and the failed run (which the Trigger.dev adapter reports to Sentry) is
 * the only sign that the web app is still serving stale pages. Anything else
 * (a 5xx, a timeout, a network error) throws a plain error so the run is
 * retried.
 */
export async function postWebAppRevalidation({
  siteUrl,
  cronSecret,
  path,
  body,
  timeoutMs = 30_000,
}: {
  siteUrl: string | undefined;
  cronSecret: string | undefined;
  path: string;
  body?: unknown;
  /** How long to wait for the web app's answer. */
  timeoutMs?: number;
}): Promise<string> {
  if (!cronSecret) {
    throw new NonRetriableError(
      "CRON_SECRET is not set, so the web app's cache cannot be revalidated. Set it to the web app's CRON_SECRET.",
    );
  }
  // A blank value (a cleared env var) means unset, too, which `??` would miss.
  const base = siteUrl?.trim() ? siteUrl : DEFAULT_SITE_URL;
  let url: string;
  try {
    url = new URL(path, base).href;
  } catch {
    throw new NonRetriableError(
      `NEXT_PUBLIC_SITE_URL is not an absolute URL ("${base}"). Set it to the web app's origin, e.g. https://www.jita.space.`,
    );
  }
  const res = await fetch(url, {
    method: "POST",
    // Without it, fetch sends "node", which bot rules in front of the site
    // may block or challenge.
    headers:
      body === undefined
        ? {
            authorization: `Bearer ${cronSecret}`,
            "user-agent": JITASPACE_USER_AGENT,
          }
        : {
            authorization: `Bearer ${cronSecret}`,
            "content-type": "application/json",
            "user-agent": JITASPACE_USER_AGENT,
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 401) {
    throw new NonRetriableError(
      `${url} rejected CRON_SECRET (401). It must match the web app's CRON_SECRET.`,
    );
  }
  if (!res.ok) {
    // Set when a proxy in front of the app blocked or challenged the request.
    const mitigated = res.headers.get("cf-mitigated");
    const suffix = mitigated ? ` (cf-mitigated: ${mitigated})` : "";
    throw new Error(`${url} answered ${res.status}${suffix}`);
  }
  return url;
}
