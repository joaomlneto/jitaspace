/**
 * Refreshes `jobs/scrape/sde/sdeSchemaSnapshot.json` from CCP's published
 * JSON Schemas, the baseline `check-sde-schema` compares each new build with.
 *
 *   pnpm --filter @jitaspace/background-jobs sde:schema-snapshot [release]
 *
 * Run it once a reported schema change has been handled: the new field
 * stored, or a decision made to leave it out. `release` defaults to the
 * current one (`latest`). Review the diff before committing it.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import type { SdeSchemaSnapshot } from "../jobs/scrape/sde/sdeSchemaDrift";
import { fetchSdeText } from "../helpers/sdeHttp";
import {
  fetchLiveSdeSchema,
  isSdeRelease,
} from "../jobs/scrape/sde/sdeSchemaDrift";

const SNAPSHOT_PATH = join(
  import.meta.dirname,
  "..",
  "jobs",
  "scrape",
  "sde",
  "sdeSchemaSnapshot.json",
);

const release = process.argv[2] ?? "latest";
if (!isSdeRelease(release)) {
  throw new Error("The release is `latest` or an id such as 20261217T111834Z.");
}
const live = await fetchLiveSdeSchema(fetchSdeText, release);
if (!live) {
  throw new Error(`SDE release ${release} is not served by sde.evetech.net`);
}

const snapshot: SdeSchemaSnapshot = {
  buildNumber: live.buildNumber,
  release: live.release,
  tables: live.tables,
};
writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);

const fields = Object.values(live.tables).reduce(
  (sum, table) => sum + Object.keys(table).length,
  0,
);
console.log(
  `Wrote the schema of SDE build ${Number(live.buildNumber)}: ${Object.keys(live.tables).length} tables, ${fields} fields.`,
);
