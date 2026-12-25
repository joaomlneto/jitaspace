import { Suspense } from "react";
import { Container, Group, Loader, Stack, Text, Title } from "@mantine/core";

import { WindowFleetIcon } from "@jitaspace/eve-icons";

import { pageMetadata } from "~/lib/metadata";
import FleetWaitlist from "./page.client";

export const metadata = pageMetadata({
  title: "Fleet Waitlist",
  description:
    "Line up to join an EVE Online fleet: pick your ship and fit, check you have the skills for it, and see when the fleet commander invites you.",
  path: "/fleet/waitlist",
  badge: "Fleet",
});

// Which waitlist it is comes from the URL, read with `nuqs`, which needs a
// Suspense boundary or the route drops out of static prerendering.
export default function Page() {
  return (
    <Container size="sm">
      <Stack>
        <Group wrap="nowrap">
          <WindowFleetIcon width={48} height={48} alt="" />
          <Title order={1}>Fleet Waitlist</Title>
        </Group>
        <Text>
          Line up to join a fleet. Pick what you fly, and keep this page open to
          see when the fleet commander approves and invites you.
        </Text>
        <Suspense fallback={<Loader aria-label="Loading the waitlist" />}>
          <FleetWaitlist />
        </Suspense>
      </Stack>
    </Container>
  );
}
