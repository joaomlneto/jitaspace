"use client";

import { Badge } from "@mantine/core";

import type { WaitlistStatus } from "~/lib/fleet/waitlist";
import classes from "~/components/Fleet/Fleet.module.css";

const STATUSES: Record<WaitlistStatus, { label: string; color: string }> = {
  pending: { label: "Waiting", color: "blue" },
  approved: { label: "Approved", color: "green" },
  rejected: { label: "Turned down", color: "red" },
  invited: { label: "Invited", color: "violet" },
};

export function WaitlistStatusBadge({
  status,
}: Readonly<{ status: WaitlistStatus }>) {
  const { label, color } = STATUSES[status];
  return (
    <Badge variant="light" color={color} className={classes.whole}>
      {label}
    </Badge>
  );
}
