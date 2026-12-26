"use client";

import { Alert } from "@mantine/core";

/** Says the waitlist takes nobody new for now. */
export function SignUpsPaused() {
  return (
    <Alert color="orange" title="Sign-ups are paused">
      The fleet commander is not taking new pilots right now. This page updates
      by itself when they do.
    </Alert>
  );
}
