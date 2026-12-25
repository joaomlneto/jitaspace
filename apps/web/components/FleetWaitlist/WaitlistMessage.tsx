"use client";

import { useState } from "react";
import { Button, Group, Text } from "@mantine/core";

import classes from "~/components/Fleet/Fleet.module.css";
import { MessageForm } from "./MessageForm";

/** The message pilots see, which a leader can change in place. */
export function WaitlistMessage({
  message,
  isPending,
  onSave,
}: Readonly<{
  message: string;
  isPending: boolean;
  /** Answers whether it was saved. */
  onSave: (message: string) => Promise<boolean>;
}>) {
  const [isEditing, setIsEditing] = useState(false);
  return isEditing ? (
    <MessageForm
      initial={message}
      submitLabel="Save message"
      isPending={isPending}
      onCancel={() => setIsEditing(false)}
      onSubmit={(next) =>
        void onSave(next).then((worked) => {
          if (worked) setIsEditing(false);
        })
      }
    />
  ) : (
    <Group gap="xs" align="flex-start">
      {message && (
        <Text size="sm" className={classes.message}>
          {message}
        </Text>
      )}
      <Button
        size="compact-xs"
        variant="default"
        onClick={() => setIsEditing(true)}
      >
        {message ? "Edit message" : "Add a message"}
      </Button>
    </Group>
  );
}
