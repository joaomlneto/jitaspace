import { Container, Stack } from "@mantine/core";
import { NuqsAdapter } from "nuqs/adapters/react";

import {
  PiPageHeader,
  SchematicsBrowser,
} from "~/components/PlanetaryInteraction";
import { pageMetadata } from "~/lib/metadata";
import { readPiCatalog } from "../catalog";

export const metadata = pageMetadata({
  title: "Planetary Schematics",
  description:
    "Every EVE Online planetary industry schematic in one diagram: which planets have each raw resource, and how it is refined into basic, refined, specialized and advanced commodities.",
  path: "/planetary-interaction/schematics",
  badge: "Planetary Interaction",
});

export default async function Page() {
  const catalog = await readPiCatalog();
  return (
    <Container size="xl">
      <Stack>
        <PiPageHeader
          active="schematics"
          title="Planetary Schematics"
          description="How raw resources from each type of planet are refined, tier by tier, into advanced commodities."
        />
        {/* The React adapter, so the search and selection do not drop the page out of its static HTML. */}
        <NuqsAdapter>
          <SchematicsBrowser catalog={catalog} />
        </NuqsAdapter>
      </Stack>
    </Container>
  );
}
