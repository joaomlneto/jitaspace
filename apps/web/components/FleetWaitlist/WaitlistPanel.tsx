"use client";

import { useState } from "react";
import { Alert, Card, Group, Stack, Text } from "@mantine/core";

import { useTypes } from "@jitaspace/hooks";

import type { LeaderWaitlistEntry } from "~/lib/fleet/waitlist";
import classes from "~/components/Fleet/Fleet.module.css";
import { countBy, groupShips } from "~/lib/fleet/rows";
import { InviteNotice } from "./InviteNotice";
import { MessageForm } from "./MessageForm";
import { ShipClassFilter } from "./ShipClassFilter";
import { useFleetInvite } from "./useFleetInvite";
import { useFleetWaitlist } from "./useFleetWaitlist";
import { WaitlistHeading } from "./WaitlistHeading";
import { WaitlistMessage } from "./WaitlistMessage";
import { WaitlistTable } from "./WaitlistTable";
import { WaitlistToolbar } from "./WaitlistToolbar";

export interface WaitlistPanelProps {
  fleetId: number;
  /** The user's character that leads the fleet; its boss if they have it. */
  leaderId: number;
  isBoss: boolean;
  /** Who ESI says is in the fleet. Only the boss can know. */
  inFleet?: number[];
}

/** The leaders' side of the fleet's waitlist. */
export function WaitlistPanel({
  fleetId,
  leaderId,
  isBoss,
  inFleet,
}: Readonly<WaitlistPanelProps>) {
  const { waitlist, error, isPending, act } = useFleetWaitlist(
    fleetId,
    leaderId,
    inFleet,
  );
  const sendInvite = useFleetInvite(fleetId, isBoss ? leaderId : undefined);
  const [isInviting, setIsInviting] = useState(false);
  const [shipClass, setShipClass] = useState("all");

  const entries = waitlist?.entries ?? [];
  const counts = countBy(entries, ({ fit }) => fit.shipTypeId);
  const { data: types } = useTypes(counts.map(({ id }) => id));
  const groups = groupShips(counts, (typeId) => types[typeId]?.group_id);
  const shown = groups.find(({ groupId }) => String(groupId) === shipClass);
  const approved = entries.filter(({ status }) => status === "approved");

  const invite = async (wanted: LeaderWaitlistEntry[]) => {
    if (!sendInvite) return;
    setIsInviting(true);
    for (const { characterId, revision } of wanted) {
      if (await sendInvite(characterId)) {
        await act({
          action: "review",
          characterId,
          revision,
          status: "invited",
        });
      }
    }
    setIsInviting(false);
  };

  if (!waitlist) {
    return (
      <Card withBorder>
        <Stack gap="sm">
          <WaitlistHeading waitlist={waitlist} />
          {waitlist === null ? (
            <>
              <Text size="sm">
                Let pilots line up to join. You get a link to hand out; whoever
                opens it picks a ship and a fit, and you choose whom to invite.
              </Text>
              <MessageForm
                submitLabel="Open a waitlist"
                isPending={isPending}
                onSubmit={(message) => void act({ action: "open", message })}
              />
            </>
          ) : (
            <Text size="sm" className={classes.secondary}>
              {error?.message ?? "Looking for this fleet's waitlist…"}
            </Text>
          )}
        </Stack>
      </Card>
    );
  }

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <WaitlistHeading waitlist={waitlist} />
        <WaitlistToolbar
          waitlist={waitlist}
          isBusy={isPending}
          isInviting={isInviting}
          act={act}
          onInviteApproved={
            sendInvite ? () => void invite(approved) : undefined
          }
          approvedCount={approved.length}
        />
      </Group>

      {error && (
        <Alert color="orange" title="The waitlist is not up to date">
          {error.message}
        </Alert>
      )}

      <WaitlistMessage
        message={waitlist.message}
        isPending={isPending}
        onSave={(message) => act({ action: "update", message })}
      />

      <InviteNotice
        isBoss={isBoss}
        canInvite={sendInvite !== null}
        leaderId={leaderId}
      />

      {groups.length > 1 && (
        <ShipClassFilter
          groups={groups}
          total={entries.length}
          value={shown ? shipClass : "all"}
          onChange={setShipClass}
        />
      )}

      <WaitlistTable
        entries={
          shown
            ? entries.filter(({ fit }) =>
                shown.ships.some(({ id }) => id === fit.shipTypeId),
              )
            : entries
        }
        actions={{
          isBusy: isPending || isInviting,
          approve: ({ characterId, revision }) =>
            void act({
              action: "review",
              characterId,
              revision,
              status: "approved",
            }),
          reject: ({ characterId, revision }, reason) =>
            void act({
              action: "review",
              characterId,
              revision,
              status: "rejected",
              ...(reason && { reason }),
            }),
          remove: ({ characterId }) =>
            void act({ action: "remove", characterId }),
          ...(sendInvite && { invite: (entry) => void invite([entry]) }),
        }}
      />
    </Stack>
  );
}
