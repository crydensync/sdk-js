/**
 * Mirrors the `code` strings in the api repo's httpapi/errors.go
 * mapping table exactly. If a new engine error is ever mapped there,
 * add it here too — this union is the client-side half of that same
 * contract, not an independent guess at what errors might occur.
 */
export type CrydenErrorCode =
  | "missing_auth_header"
  | "rate_limited"
  | "invalid_credentials"
  | "user_exists"
  | "account_locked"
  | "verification_token_invalid"
  | "verification_token_expired"
  | "session_not_owned"
  | "not_found"
  | "invalid_token"
  | "token_reused"
  | "invalid_access_token"
  | "bad_request"
  | "internal_error"
  | "network_error"; // client-side only — the request never reached the server

export class CrydenError extends Error {
  code: CrydenErrorCode;
  status: number;

  constructor(code: CrydenErrorCode, message: string, status: number) {
    super(message);
    this.name = "CrydenError";
    this.code = code;
    this.status = status;
  }
}
