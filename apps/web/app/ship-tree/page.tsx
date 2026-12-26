import { Suspense } from "react";
import { Container, Group, Skeleton, Stack, Title } from "@mantine/core";

import { ShipsIcon } from "@jitaspace/eve-icons";

import { pageMetadata } from "~/lib/metadata";
import { getShipTreeShips } from "./data";
import ShipTreePage from "./page.client";
import { ShipList } from "./ShipList";

export const metadata = pageMetadata({
  title: "Ship Tree",
  description:
    "Browse EVE Online's ship tree for every faction: which hulls branch from which, where Omega-only ships begin, and which ones you can fly.",
  path: "/ship-tree",
  badge: "Ships",
});

// The tree is reference data and the page renders for anyone. Skills are an
// overlay for a logged-in character, so nothing here reads the session. The
// tree uses `nuqs`, which needs a Suspense boundary or the route drops out of
// static prerendering. That leaves only its placeholder in the page's HTML, so
// the title and the ship list are rendered outside it, for search engines and
// for anyone waiting on the script.
export default async function Page() {
  const factions = await getShipTreeShips();
  return (
    <Container fluid>
      <Stack gap="xl">
        <Stack gap="md">
          <Group>
            <ShipsIcon width={48} />
            <Title>Ship Tree</Title>
          </Group>
          <Suspense
            fallback={
              // As tall as the tree with its controls and credit line, so that
              // the list below stays put when the tree arrives.
              <Skeleton
                h={{ base: 783, sm: "calc(100dvh - 180px)" }}
                mih={{ sm: 580 }}
                role="status"
                aria-label="Loading"
              />
            }
          >
            <ShipTreePage />
          </Suspense>
        </Stack>
        <ShipList factions={factions} />
      </Stack>
    </Container>
  );
}
