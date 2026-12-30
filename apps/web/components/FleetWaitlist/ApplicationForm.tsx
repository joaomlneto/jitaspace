"use client";

import { useState } from "react";
import { Button, Group, Select, Stack, Text, Textarea } from "@mantine/core";

import type { WaitlistEntry } from "~/lib/fleet/waitlist";
import classes from "~/components/Fleet/Fleet.module.css";
import { GrantAccessButton } from "~/components/Fleet/GrantAccessButton";
import { OwnVerdict } from "~/components/Fleet/OwnVerdict";
import { useFitChecks } from "~/components/Fleet/useFleetFits";
import { useHasScope } from "~/components/Fleet/useHasScope";
import { MAX_WAITLIST_NOTE } from "~/lib/fleet/waitlist";
import { SIGN_UP_SCOPES } from "./signUpScopes";
import { usePlaceAction } from "./usePlaceAction";
import { useShipChoices } from "./useShipChoices";

/** What a character signs up with, or changes it to. */
export function ApplicationForm({
  code,
  characterId,
  current,
  onDone,
}: Readonly<{
  code: string;
  characterId: number;
  /** What the character is on the waitlist with, when changing it. */
  current?: WaitlistEntry;
  onDone?: () => void;
}>) {
  const hasScope = useHasScope();
  const missingScopes = SIGN_UP_SCOPES.filter(
    (scope) => !hasScope(characterId, scope),
  );
  const { choices, isLoading } = useShipChoices(characterId, current?.fit);
  const [selected, setSelected] = useState<string | null>(
    current ? "kept" : null,
  );
  const [note, setNote] = useState(current?.note ?? "");
  const fit = selected === null ? undefined : choices.get(selected)?.fit;
  const checked = fit
    ? [{ key: "application", ownerId: characterId, fit }]
    : [];
  const missing = useFitChecks(characterId, checked).application;
  const { mutate, isPending, error } = usePlaceAction(code, characterId);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!fit) return;
        mutate(
          {
            action: "join",
            application: {
              fit,
              note: note.trim(),
              ...(missing && {
                skills: {
                  canFly: missing.length === 0,
                  missingSkills: missing.length,
                },
              }),
            },
          },
          { onSuccess: () => onDone?.() },
        );
      }}
    >
      <Stack gap="sm" align="flex-start">
        {choices.size > 0 || missingScopes.length === 0 ? (
          <Select
            w="100%"
            label="What will you fly?"
            description="One of your saved fittings, or just the ship you are in."
            placeholder={isLoading ? "Loading your fittings" : "Pick a ship"}
            nothingFoundMessage="No saved fittings"
            data={[...choices].map(([value, { label }]) => ({ value, label }))}
            value={selected}
            onChange={setSelected}
            searchable
          />
        ) : null}
        {missingScopes.length > 0 && (
          <Stack gap={4} align="flex-start">
            <Text size="sm">
              To pick a ship or fit and check your skills for it, this page
              needs access to them.
            </Text>
            <GrantAccessButton
              characterId={characterId}
              scopes={missingScopes}
              label="Grant access to ship, fittings and skills"
            />
          </Stack>
        )}
        {checked.map((entry) => (
          <OwnVerdict
            key={entry.key}
            characterId={characterId}
            fit={entry}
            fits={checked}
          />
        ))}
        <Textarea
          w="100%"
          label="Note for the fleet commander (optional)"
          autosize
          maxRows={4}
          maxLength={MAX_WAITLIST_NOTE}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        <Text size="xs" className={classes.secondary}>
          The fleet&apos;s commanders see your name, ship, fit and note, and
          whether you have the skills for it. Other pilots see only which ships
          are waiting.
          {current &&
            " After a change they have to approve you again, but you keep your place in time."}
        </Text>
        {error && (
          <Text size="sm" c="red" role="alert">
            {error.message}
          </Text>
        )}
        <Group gap="xs">
          <Button type="submit" size="sm" disabled={!fit} loading={isPending}>
            {current ? "Save" : "Join the waitlist"}
          </Button>
          {onDone && (
            <Button size="sm" variant="default" onClick={onDone}>
              Cancel
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}
