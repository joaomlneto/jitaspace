import type { Metadata } from "next";
import { Suspense } from "react";

import { PageSkeleton } from "~/components/PageSkeleton";
import { pageMetadata } from "~/lib/metadata";
import { parsePositiveEntityId } from "~/lib/routeParams";
import PageClient from "./page.client";

/**
 * A player structure's name, type and owner are only readable through ESI by a
 * logged-in character with docking access, so the page has nothing to show a
 * crawler. It is kept out of the index rather than out of robots.txt, so the
 * market order tables that link here do not produce thousands of identical
 * pages in Search Console, and links on the page are still followed.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ structureId: string }>;
}): Promise<Metadata> {
  const { structureId } = await params;
  const id = parsePositiveEntityId(structureId);
  if (id === null) return { robots: { index: false } };
  return {
    ...pageMetadata({
      title: `Structure ${id}`,
      description:
        "A player-owned structure in EVE Online. Log in with a character that can dock there to see its name, location and owner.",
      path: `/structure/${id}`,
      badge: "Structure",
    }),
    robots: { index: false, follow: true },
  };
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageClient />
    </Suspense>
  );
}
