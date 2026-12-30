"use client";

import { Button, CopyButton, Group, Text } from "@mantine/core";
import { openConfirmModal } from "@mantine/modals";

import type { LeaderAction, LeaderWaitlist } from "~/lib/fleet/waitlist";

/** The waitlist's link, and opening, pausing and closing it. */
export function WaitlistToolbar({
  waitlist,
  isBusy,
  isInviting,
  approvedCount,
  onInviteApproved,
  act,
}: Readonly<{
  waitlist: LeaderWaitlist;
  isBusy: boolean;
  isInviting: boolean;
  approvedCount: number;
  /** Absent for a leader whom ESI does not let invite. */
  onInviteApproved?: () => void;
  act: (action: LeaderAction) => Promise<boolean>;
}>) {
  const link = `${globalThis.location.origin}/fleet/waitlist?code=${waitlist.code}`;
  return (
    <Group gap="xs">
      <CopyButton value={link} timeout={3000}>
        {({ copied, copy }) => (
          <Button size="xs" onClick={copy}>
            {copied ? "Link copied" : "Copy link for pilots"}
          </Button>
        )}
      </CopyButton>
      {onInviteApproved && approvedCount > 0 && (
        <Button
          size="xs"
          variant="light"
          loading={isInviting}
          onClick={onInviteApproved}
        >
          Invite all approved ({approvedCount})
        </Button>
      )}
      <Button
        size="xs"
        variant="default"
        disabled={isBusy}
        onClick={() => void act({ action: "update", isOpen: !waitlist.isOpen })}
      >
        {waitlist.isOpen ? "Pause sign-ups" : "Resume sign-ups"}
      </Button>
      <Button
        size="xs"
        variant="default"
        disabled={isBusy}
        onClick={() =>
          openConfirmModal({
            title: "Close the waitlist?",
            children: (
              <Text size="sm">
                Everyone waiting is taken off it and the link stops working.
                This cannot be undone.
              </Text>
            ),
            labels: { confirm: "Close waitlist", cancel: "Keep it" },
            confirmProps: { color: "red" },
            onConfirm: () => void act({ action: "close" }),
          })
        }
      >
        Close waitlist
      </Button>
    </Group>
  );
}
