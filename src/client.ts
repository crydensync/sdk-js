import { StorageAdapter, defaultStorageAdapter } from "./storage";
import { CrydenError, CrydenErrorCode } from "./errors";
import { Tokens, SignUpResult, Session } from "./types";

const TOKEN_STORAGE_KEY = "cryden_tokens";

export interface CrydenOptions {
  baseUrl: string;
  storage?: StorageAdapter;
}

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export class Cryden {
  private baseUrl: string;
  private storage: StorageAdapter;

  constructor(options: CrydenOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.storage = options.storage ?? defaultStorageAdapter();
  }

  // ---- token storage ----

  private getTokens(): StoredTokens | null {
    const raw = this.storage.get(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private setTokens(tokens: StoredTokens): void {
    this.storage.set(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  }

  private clearTokens(): void {
    this.storage.remove(TOKEN_STORAGE_KEY);
  }

  /** Returns true if a token pair is currently stored. Does NOT
   * verify the access token is still valid — call verify() for that. */
  isAuthenticated(): boolean {
    return this.getTokens() !== null;
  }

  // ---- request plumbing ----

  private async rawRequest(
    path: string,
    method: string,
    body?: unknown,
    accessToken?: string
  ): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new CrydenError("network_error", "could not reach the server", 0);
    }

    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  private throwFromErrorResponse(status: number, json: any): never {
    const code: CrydenErrorCode = json?.error?.code ?? "internal_error";
    const message: string = json?.error?.message ?? "an unexpected error occurred";
    throw new CrydenError(code, message, status);
  }

  /** Makes an authenticated request. On a 401 with an expired access
   * token, transparently refreshes once and retries — the entire
   * point of a client SDK owning this instead of every consumer
   * hand-rolling it (which is exactly what typebook's api.js had to
   * do manually before this existed). */
  private async authedRequest(path: string, method: string, body?: unknown): Promise<any> {
    const tokens = this.getTokens();
    if (!tokens) {
      throw new CrydenError("invalid_access_token", "not authenticated", 401);
    }

    let { status, json } = await this.rawRequest(path, method, body, tokens.accessToken);

    if (status === 401) {
      const refreshed = await this.tryRefresh();
      if (refreshed) {
        ({ status, json } = await this.rawRequest(path, method, body, refreshed.accessToken));
      }
    }

    if (status >= 400) {
      this.throwFromErrorResponse(status, json);
    }
    return json.data;
  }

  private async tryRefresh(): Promise<StoredTokens | null> {
    const tokens = this.getTokens();
    if (!tokens) return null;

    const { status, json } = await this.rawRequest("/v1/refresh", "POST", {
      refresh_token: tokens.refreshToken,
    });

    if (status >= 400) {
      // Refresh itself failed — could be genuine expiry, or the
      // engine's reuse-detection killing the whole session family.
      // Either way, we can't keep using these tokens.
      this.clearTokens();
      return null;
    }

    const newTokens: StoredTokens = {
      accessToken: json.data.access_token,
      refreshToken: json.data.refresh_token,
    };
    this.setTokens(newTokens);
    return newTokens;
  }

  // ---- public API ----

  async signUp(email: string, password: string): Promise<SignUpResult> {
    const { status, json } = await this.rawRequest("/v1/signup", "POST", { email, password });
    if (status >= 400) this.throwFromErrorResponse(status, json);
    return json.data;
  }

  async login(email: string, password: string): Promise<Tokens> {
    const { status, json } = await this.rawRequest("/v1/login", "POST", { email, password });
    if (status >= 400) this.throwFromErrorResponse(status, json);
    const tokens: StoredTokens = {
      accessToken: json.data.access_token,
      refreshToken: json.data.refresh_token,
    };
    this.setTokens(tokens);
    return tokens;
  }

  async logout(sessionId: string): Promise<void> {
    await this.authedRequest("/v1/logout", "POST", { session_id: sessionId });
    this.clearTokens();
  }

  async logoutAll(): Promise<void> {
    await this.authedRequest("/v1/logout-all", "POST");
    this.clearTokens();
  }

  async verify(): Promise<{ user_id: string }> {
    return this.authedRequest("/v1/verify", "GET");
  }

  async listSessions(): Promise<Session[]> {
    return this.authedRequest("/v1/sessions", "GET");
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.authedRequest(`/v1/sessions/${sessionId}`, "DELETE");
  }

  /** Revokes ALL sessions on success, including the current one —
   * matching real engine behavior, not an SDK choice. Clears local
   * tokens; the caller must prompt the user to log in again. */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.authedRequest("/v1/change-password", "POST", {
      current_password: currentPassword,
      new_password: newPassword,
    });
    this.clearTokens();
  }

  async deleteAccount(currentPassword: string): Promise<void> {
    await this.authedRequest("/v1/delete-account", "POST", { current_password: currentPassword });
    this.clearTokens();
  }

  async requestEmailChange(newEmail: string): Promise<void> {
    await this.authedRequest("/v1/email/request-change", "POST", { new_email: newEmail });
  }

  /** Deliberately does NOT require authentication — matches the API,
   * since the user may be clicking the link from an email client with
   * no active session. */
  async confirmEmailChange(token: string): Promise<void> {
    const { status, json } = await this.rawRequest("/v1/email/confirm-change", "POST", { token });
    if (status >= 400) this.throwFromErrorResponse(status, json);
  }
}
