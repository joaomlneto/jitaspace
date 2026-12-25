import { pageMetadata } from "~/lib/metadata";
import FleetPage from "./page.client";

export const metadata = pageMetadata({
  title: "Fleet",
  description:
    "See your current EVE Online fleet: its pilots, ships, systems and message of the day. Share your ship, location and status with your fleet commander, and post fits to see who can fly them.",
  path: "/fleet",
  badge: "Fleet",
});

export default function Page() {
  return <FleetPage />;
}
