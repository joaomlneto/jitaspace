/**
 * Why a possession proof could not be created or was rejected.
 *
 * - `malformed`: the token or proof is not in the expected format.
 * - `unsupported_algorithm`: the token is not `RS256`, or the proof not `GQ256`.
 * - `unsupported_key`: EVE's key for the token is not one the proof supports.
 * - `invalid_token`: the token's signature is not valid, so nothing can be proven.
 * - `audience_mismatch`: the proof was made for a different verifier.
 * - `nonce_mismatch`: the proof answers a different challenge.
 * - `claim_invalid`: a claim of the token is not acceptable; see
 *   {@link EveSsoPossessionProofError.claim}.
 * - `invalid_proof`: the proof does not show possession of the token.
 */
export type EveSsoPossessionProofErrorCode =
  | "malformed"
  | "unsupported_algorithm"
  | "unsupported_key"
  | "invalid_token"
  | "audience_mismatch"
  | "nonce_mismatch"
  | "claim_invalid"
  | "invalid_proof";

/**
 * Thrown by `createEveSsoPossessionProof` and `verifyEveSsoPossessionProof`.
 *
 * Messages are fixed text: they never quote the token, the proof or a claim,
 * so an error is safe to log. For the same reason an underlying parse error is
 * not attached as `cause` — a `SyntaxError` from `JSON.parse` quotes its input.
 */
export class EveSsoPossessionProofError extends Error {
  readonly code: EveSsoPossessionProofErrorCode;
  /** Set only when code is "claim_invalid". */
  readonly claim?: "iss" | "aud" | "azp" | "exp" | "nbf";

  constructor(
    message: string,
    details: {
      code: EveSsoPossessionProofErrorCode;
      claim?: EveSsoPossessionProofError["claim"];
    },
  ) {
    super(message);
    this.name = "EveSsoPossessionProofError";
    this.code = details.code;
    this.claim = details.claim;
  }
}
