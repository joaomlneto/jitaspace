"use client";

import { useEffect, useRef } from "react";
import { hideNotification, showNotification } from "@mantine/notifications";

import type { WaitlistEntry } from "~/lib/fleet/waitlist";
import { notifyInBrowser } from "~/lib/browserNotification";

const NEWS: Record<WaitlistEntry["status"] | "gone", string | null> = {
  pending: null,
  approved: "is approved for the fleet. An invite should follow.",
  rejected: "was turned down for now.",
  invited: "is being invited to the fleet. Accept it in EVE.",
  gone: "is no longer on the waitlist.",
};

/** Tells the user when a leader decides something about their character. */
export function PlaceNews({
  characterId,
  name,
  entry,
}: Readonly<{
  characterId: number;
  name: string;
  entry: WaitlistEntry | null | undefined;
}>) {
  const status = entry === null ? "gone" : entry?.status;
  const reason = entry?.reason;
  const last = useRef(status);
  useEffect(() => {
    const before = last.current;
    last.current = status;
    // The first answer is where things stand, not news.
    if (!status || !before || status === before) return;
    const news = NEWS[status];
    if (!news) return;
    const quotedReason = reason ? ` "${reason}"` : "";
    const text = `${name} ${news}${quotedReason}`;
    // One at a time per character. Mantine ignores a notification whose id is
    // still on screen, so the last one goes first.
    const id = `waitlist-${characterId}`;
    hideNotification(id);
    showNotification({
      id,
      closeButtonProps: { "aria-label": "Dismiss" },
      title: "Fleet waitlist",
      message: text,
      autoClose: status === "gone" ? undefined : false,
    });
    if (!document.hasFocus()) notifyInBrowser("Fleet waitlist", text);
  }, [status, reason, characterId, name]);
  return null;
}
