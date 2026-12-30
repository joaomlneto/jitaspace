"use client";

import { createParser, useQueryState } from "nuqs";

import { WaitlistSignUp } from "~/components/FleetWaitlist/WaitlistSignUp";
import { waitlistCodeSchema } from "~/lib/fleet/waitlist";

const parseAsWaitlistCode = createParser({
  parse: (value) => waitlistCodeSchema.safeParse(value).data ?? null,
  serialize: String,
});

export default function FleetWaitlist() {
  const [code] = useQueryState("code", parseAsWaitlistCode);
  return <WaitlistSignUp key={code} code={code} />;
}
