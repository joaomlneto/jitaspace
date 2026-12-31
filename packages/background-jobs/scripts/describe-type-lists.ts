/**
 * Writes plain-language descriptions of type lists into
 * `TypeList.customDescription`. CCP ships most lists with only an internal
 * name, such as `FleetEvaluationIsFleetShip`. Claude writes the text
 * from each list's rules, members and uses; the list's page shows it, labelled
 * AI-generated.
 *
 *   pnpm --filter @jitaspace/background-jobs describe-type-lists <command>
 *
 * The describe-type-lists job does the same for the lists an SDE ingest adds or
 * changes; use this to describe many at once (the Batch API costs half) or to
 * rewrite them after changing the prompt.
 *
 * Commands (count, payload, sample, submit, collect, write) are documented in
 * scripts/lib/describeWithClaude.ts. The rules a description follows are in
 * utils/typeListDescriptions.ts; the main one is that it says what the list is
 * for before it says what is in it.
 */
import { typeListDescriber } from "../helpers/typeListDescriber";
import { runDescriber } from "./lib/describeWithClaude";

await runDescriber(typeListDescriber, process.argv.slice(2));
