import { pageMetadata } from "~/lib/metadata";
import AssetsPage from "./page.client";

export const metadata = pageMetadata({
  title: "Assets",
  description:
    "Browse your EVE Online character and corporation assets: search every item and drill into ships, containers and stations.",
  path: "/assets",
  badge: "Assets",
});

export default function Page() {
  return <AssetsPage />;
}
