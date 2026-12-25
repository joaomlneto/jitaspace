"use client";

import { Button, Group } from "@mantine/core";

import type { WaitlistActions } from "./WaitlistTable";
import type { LeaderWaitlistEntry } from "~/lib/fleet/waitlist";
import { RejectButton } from "./RejectButton";

/** What a leader can do about a waiting pilot. */
export function RowActions({
  entry,
  name,
  actions,
}: Readonly<{
  entry: LeaderWaitlistEntry;
  /** The pilot's, for a screen reader. */
  name: string;
  actions: WaitlistActions;
}>) {
  const { isBusy, approve, reject, remove, invite } = actions;
  const canApprove = entry.status === "pending" || entry.status === "rejected";
  return (
    <Group gap={6} wrap="nowrap">
      {canApprove && (
        <Button
          size="compact-sm"
          variant="light"
          color="green"
          disabled={isBusy}
          onClick={() => approve(entry)}
        >
          Approve
        </Button>
      )}
      {invite && !canApprove && (
        <Button
          size="compact-sm"
          variant="light"
          disabled={isBusy}
          onClick={() => invite(entry)}
        >
          {entry.status === "invited" ? "Invite again" : "Invite"}
        </Button>
      )}
      {entry.status !== "rejected" && (
        <RejectButton
          name={name}
          disabled={isBusy}
          onReject={(reason) => reject(entry, reason)}
        />
      )}
      <Button
        size="compact-sm"
        variant="default"
        disabled={isBusy}
        onClick={() => remove(entry)}
      >
        Remove
      </Button>
    </Group>
  );
}
