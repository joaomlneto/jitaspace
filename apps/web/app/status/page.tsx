import { Suspense } from "react";
import { connection } from "next/server";

import type { SdeLastModifiedResponse } from "./types";
import { PageSkeleton } from "~/components/PageSkeleton";
import { pageMetadata } from "~/lib/metadata";
import { getSdeIngestState } from "./actions";
import StatusPageClient from "./page.client";

export const metadata = pageMetadata({
  title: "Server Status",
  description:
    "EVE Online Tranquility server status and JitaSpace service health.",
  path: "/status",
  badge: "JitaSpace",
});

/** CCP's latest published SDE build. The response is cached for a minute. */
async function getSdeLastModified() {
  return await fetch(
    "https://developers.eveonline.com/static-data/tranquility/latest.jsonl",
    {
      next: { revalidate: 60 },
    },
  ).then((res) => res.json() as Promise<SdeLastModifiedResponse>);
}

/**
 * The live part of the page. The shell around it (layout and skeleton) is
 * prerendered; this streams in on each request.
 */
async function StatusPageContent() {
  // Say so explicitly. Left to infer it, Next decided from how the Redis read
  // behaved during the prerender. Where that read fails at once (a build given
  // a placeholder `REDIS_URL`, say), `getSdeIngestState` returns `null`
  // without waiting on anything and the build bakes the page as fully static,
  // while every later revalidation reaches Redis and leaves a dynamic hole.
  // Next fixes at build time how it answers in-app navigations, so it went on
  // serving the static payload, by then only the skeleton, and the browser
  // threw "Connection closed" on every navigation to this page.
  await connection();

  const sdeLastModifiedData = await getSdeLastModified().catch(() => null);
  const sdeIngestState = await getSdeIngestState().catch(() => null);

  return (
    <StatusPageClient
      sdeLastModifiedData={sdeLastModifiedData}
      sdeIngestState={sdeIngestState}
    />
  );
}

export default function StatusPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StatusPageContent />
    </Suspense>
  );
}
