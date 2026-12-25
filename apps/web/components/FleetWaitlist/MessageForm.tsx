"use client";

import { useState } from "react";
import { Button, Group, Stack, Textarea } from "@mantine/core";

import { MAX_WAITLIST_MESSAGE } from "~/lib/fleet/waitlist";

/** What the leaders tell the pilots on the waitlist's page. */
export function MessageForm({
  initial = "",
  submitLabel,
  isPending,
  onSubmit,
  onCancel,
}: Readonly<{
  initial?: string;
  submitLabel: string;
  isPending: boolean;
  onSubmit: (message: string) => void;
  onCancel?: () => void;
}>) {
  const [message, setMessage] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(message.trim());
      }}
    >
      <Stack gap="xs" align="flex-start">
        <Textarea
          w="100%"
          label="Message for the pilots (optional)"
          description="What you fly, what you need, where to meet, how to join voice."
          autosize
          minRows={2}
          maxRows={8}
          maxLength={MAX_WAITLIST_MESSAGE}
          value={message}
          onChange={(event) => setMessage(event.currentTarget.value)}
        />
        <Group gap="xs">
          <Button type="submit" size="xs" loading={isPending}>
            {submitLabel}
          </Button>
          {onCancel && (
            <Button size="xs" variant="default" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}
