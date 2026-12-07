import { Suspense } from "react";
import { connection } from "next/server";

import type { SdeLastModifiedResponse, VercelStatusResponse } from "./types";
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

async function getVercelStatus() {
  "use server";

  return await fetch("https://www.vercel-status.com/api/v2/status.json", {
    next: { revalidate: 60 },
  }).then((res) => res.json() as Promise<VercelStatusResponse>);
}

async function getSdeLastModified() {
  "use server";

  return await fetch(
    "https://developers.eveonline.com/static-data/tranquility/latest.jsonl",
    {
      next: { revalidate: 60 },
    },
  ).then((res) => res.json() as Promise<SdeLastModifiedResponse>);
}

async function StatusPageContent() {
  // Always a request-time render. Without this the page is static or dynamic
  // depending on whether Redis answered during the prerender: a build that
  // cannot reach Redis (the Docker image build) gets `null` back from
  // `getSdeIngestState` at once and bakes the page as fully static, while
  // every later revalidation reaches Redis and leaves a dynamic hole. Next
  // decides at build time how to answer in-app navigations, so it went on
  // serving the static payload, by then only the skeleton, and the browser
  // threw "Connection closed" on every navigation to this page.
  await connection();

  const vercelStatusData = await getVercelStatus().catch(() => null);
  const sdeLastModifiedData = await getSdeLastModified().catch(() => null);
  const sdeIngestState = await getSdeIngestState().catch(() => null);

  return (
    <StatusPageClient
      vercelStatusData={vercelStatusData}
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
