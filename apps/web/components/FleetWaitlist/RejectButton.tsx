"use client";

import { useState } from "react";
import { Button, Popover, Stack, TextInput } from "@mantine/core";

import { MAX_WAITLIST_NOTE } from "~/lib/fleet/waitlist";

/** Turning a pilot down asks why, since they are told. */
export function RejectButton({
  name,
  disabled,
  onReject,
}: Readonly<{
  name: string;
  disabled: boolean;
  onReject: (reason: string) => void;
}>) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <Popover
      opened={isOpen}
      onChange={setIsOpen}
      trapFocus
      withArrow
      width={280}
      shadow="md"
    >
      <Popover.Target>
        <Button
          size="compact-sm"
          variant="default"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
        >
          Turn down
        </Button>
      </Popover.Target>
      <Popover.Dropdown aria-label={`Turn down ${name}`}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onReject(reason.trim());
            setIsOpen(false);
            setReason("");
          }}
        >
          <Stack gap="xs">
            <TextInput
              label="Why? (optional)"
              description="The pilot sees this, and can change their ship and try again."
              maxLength={MAX_WAITLIST_NOTE}
              value={reason}
              onChange={(event) => setReason(event.currentTarget.value)}
              data-autofocus
            />
            <Button type="submit" size="compact-sm" color="red" variant="light">
              Turn down
            </Button>
          </Stack>
        </form>
      </Popover.Dropdown>
    </Popover>
  );
}
