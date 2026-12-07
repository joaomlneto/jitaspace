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
