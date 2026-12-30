"use client";

import { Alert, Loader, Stack } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

import { useAuthStoreHasHydrated } from "@jitaspace/hooks";

import { WAITLIST_INTERVAL_MS } from "~/lib/fleet/waitlist";
import { fetchSummary } from "~/lib/fleet/waitlistClient";
import { OwnPilots } from "./OwnPilots";
import { summaryKey } from "./usePlaceAction";
import { WaitlistSummaryCard } from "./WaitlistSummaryCard";

/** A fleet's waitlist, for the pilots who were given its link. */
export function WaitlistSignUp({ code }: Readonly<{ code: string | null }>) {
  const hasHydrated = useAuthStoreHasHydrated();
  const { data: summary, error } = useQuery({
    queryKey: summaryKey(code ?? ""),
    queryFn: () => fetchSummary(code ?? ""),
    enabled: code !== null,
    refetchInterval: (query) =>
      query.state.data === null ? false : WAITLIST_INTERVAL_MS,
    refetchIntervalInBackground: true,
    retry: false,
  });

  if (code === null) {
    return (
      <Alert color="blue" title="You need a link">
        Every waitlist has a link of its own. Ask your fleet commander for it,
        and open it to sign up. Commanders open a waitlist from the Fleet page.
      </Alert>
    );
  }
  if (summary === null) {
    return (
      <Alert color="blue" title="This waitlist is closed">
        The fleet commander closed it, or nobody has looked after it for hours.
        If the fleet is still running, ask them for a new link.
      </Alert>
    );
  }
  if (!summary) {
    return error ? (
      <Alert color="orange" title="The waitlist could not be loaded">
        {error.message} This page keeps trying.
      </Alert>
    ) : (
      <Loader aria-label="Loading the waitlist" />
    );
  }
  return (
    <Stack>
      <WaitlistSummaryCard summary={summary} />
      {hasHydrated && <OwnPilots code={code} isOpen={summary.isOpen} />}
    </Stack>
  );
}
