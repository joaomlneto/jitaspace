"use client";

import { useState } from "react";
import { Button, Group, Text } from "@mantine/core";

import classes from "~/components/Fleet/Fleet.module.css";
import {
  askForNotifications,
  notificationAccess,
} from "~/lib/browserNotification";

/** Offers the browser's own notifications, while they are still undecided. */
export function NotifyMe() {
  const [access, setAccess] = useState(notificationAccess);
  if (access !== "default") return null;
  return (
    <Group gap="xs">
      <Button
        size="compact-sm"
        variant="default"
        onClick={() => void askForNotifications().then(setAccess)}
      >
        Notify me of changes
      </Button>
      <Text size="xs" className={classes.secondary}>
        Your browser tells you when you are approved or invited, as long as this
        page stays open.
      </Text>
    </Group>
  );
}
