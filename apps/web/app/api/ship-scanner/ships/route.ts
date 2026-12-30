import { readShips } from "~/components/ShipScanner/readShips";

/**
 * The ships the scanning helper offers, for a page that opens it on demand.
 * Prerendered at build and refreshed by the next SDE ingest.
 */
export async function GET(): Promise<Response> {
  return Response.json((await readShips()) ?? []);
}
