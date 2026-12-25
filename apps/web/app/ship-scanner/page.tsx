import { notFound } from "next/navigation";

import { readShips } from "~/components/ShipScanner/readShips";
import { pageMetadata } from "~/lib/metadata";
import ShipScannerPage from "./page.client";

export const metadata = pageMetadata({
  title: "Ship Scanning Helper",
  description:
    "Combine the results of several EVE Online Ship Scanner scans into one ship fitting.",
  path: "/ship-scanner",
  badge: "Ship Scanner",
});

export default async function Page() {
  const ships = await readShips();
  if (!ships) notFound();
  return <ShipScannerPage ships={ships} />;
}
