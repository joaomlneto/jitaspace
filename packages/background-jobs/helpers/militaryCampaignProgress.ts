/**
 * The live state of the military campaigns and their objectives, as one
 * document in the shape EVE Ref archives it:
 * `{ [campaignId]: { ...campaign, objectives: { [objectiveId]: objective } } }`.
 * ESI serves it in pieces: the campaigns, then each campaign's objectives.
 */
import {
  getMilitaryCampaignsListing,
  getMilitaryCampaignsObjectivesListing,
} from "@jitaspace/esi-client";

/** A campaign's objectives fit one page today; this only stops a cursor that loops. */
const MAX_OBJECTIVE_PAGES = 50;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Builds the document from ESI. */
export async function fetchMilitaryCampaigns(timeoutMs: number) {
  const config = () => ({ signal: AbortSignal.timeout(timeoutMs) });
  const listing = await getMilitaryCampaignsListing(undefined, config());
  const document: Record<string, unknown> = {};
  for (const campaign of listing.data.campaigns) {
    const objectives: Record<string, unknown> = {};
    let after = "0";
    for (let page = 0; page < MAX_OBJECTIVE_PAGES; page++) {
      const { data } = await getMilitaryCampaignsObjectivesListing(
        campaign.id,
        { after },
        undefined,
        config(),
      ); // NOSONAR: one request at a time
      for (const objective of data.objectives) {
        objectives[objective.id] = objective;
      }
      const next = data.cursor?.after;
      if (data.objectives.length === 0 || !next) break;
      after = next;
    }
    document[campaign.id] = { ...campaign, objectives };
  }
  return { data: document as unknown, headers: listing.headers };
}

/** The document's campaigns. */
export const campaignEntries = (response: unknown): unknown[] | null =>
  isRecord(response) && !("error" in response) ? Object.values(response) : null;

/**
 * The document's objectives, each carrying its campaign's id as
 * `campaign_id`. Null if a campaign comes without its objectives: taking it
 * as having none would end every one of them.
 */
export function objectiveEntries(response: unknown): unknown[] | null {
  const campaigns = campaignEntries(response);
  if (campaigns === null) return null;
  const entries: unknown[] = [];
  for (const campaign of campaigns) {
    if (!isRecord(campaign) || !isRecord(campaign.objectives)) return null;
    for (const objective of Object.values(campaign.objectives)) {
      entries.push(
        isRecord(objective)
          ? { ...objective, campaign_id: campaign.id }
          : objective,
      );
    }
  }
  return entries;
}
