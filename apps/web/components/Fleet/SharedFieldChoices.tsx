"use client";

import { Checkbox, Stack } from "@mantine/core";

import { useFleetSettings } from "./fleetStore";
import { PILOT_FIELDS } from "./pilotFields";

/** What the user's pilots tell the fleet about themselves. */
export function SharedFieldChoices({
  isBoss,
  disabled,
}: Readonly<{ isBoss: boolean; disabled: boolean }>) {
  const settings = useFleetSettings();
  return (
    <Stack gap="xs" role="group" aria-label="What to share">
      {PILOT_FIELDS.map(({ field, label, description }) => (
        <Checkbox
          key={field}
          checked={settings.fields[field]}
          onChange={(event) => {
            settings.setField(field, event.currentTarget.checked);
          }}
          label={label}
          description={description}
          disabled={disabled}
        />
      ))}
      {isBoss && (
        <Checkbox
          checked={settings.shareRoster}
          onChange={(event) => {
            settings.setShareRoster(event.currentTarget.checked);
          }}
          label="Fleet structure"
          description="Who is in which wing and squad, and the message of the day, for everyone in the fleet. EVE gives this to you as the boss only."
          disabled={disabled}
        />
      )}
    </Stack>
  );
}
