import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { DataSource } from 'typeorm';
import { GOOGLE_OIDC, webOrigins, type Environment } from '../../config/environment';
import { GoogleSources } from '../google/google-sources';
import { SecretBox } from './mfa-crypto';
import { MC_SIGN_IN_READY, signInAvailable } from './google-setup';

/**
 * Section 71 part 1, Sign in with Google (staff only): OpenID Connect's authorization code flow with PKCE (S256), state and
 * nonce. Google's ID token is checked with jose (a maintained JOSE library, as docs/identity-architecture.md asks;
 * openid-client 6 is an ES module the API's test runner can't load, jose 5 ships CommonJS): its RS256 signature against
 * Google's published keys (jose fetches and caches them), the issuer, the audience (our client) and the expiry; then the
 * nonce, a verified email and the company domain (hd). Nothing here keeps tokens: the ID token's claims are read once and
 * dropped, and Google's access token is never used.
 */
export interface GoogleIdentity { issuer: string; subject: string; email: string }
/**
 * Section 75, slice 4: one OAuth client per Google account. The main company's comes from Render's settings (connectionId
 * null); each MC's is stored on its connection, its secret encrypted with GOOGLE_KEYS_ENCRYPTION_KEY. Each client is
 * Internal to its own Google account, so it signs in only that account's users, and its domain is the hd it asks for.
 */
export interface OidcClient { connectionId: string | null; clientId: string; clientSecret: string; domain: string }
/** Safe codes only, never Google's message, a token or an email. */
/** Google's key list couldn't be fetched or read. */
class KeysUnreachable extends Error { constructor(readonly code: 'TIMEOUT' | 'NETWORK') { super(code); } }
export class GoogleSignInError extends Error {
  constructor(readonly code: string) { super(code); }
}
const REQUEST_TIMEOUT_MS = 10_000;
/** How far apart our clock and Google's may be when reading exp and iat. */
const CLOCK_SKEW_S = 120;
const b64url = (bytes: Buffer) => bytes.toString('base64url');

@Injectable()
export class GoogleOidc {
  private readonly logger = new Logger('GoogleSignIn');
  private readonly clientId: string | null;
  private readonly clientSecret: string | null;
  readonly domain: string | null;
  private readonly base: string;
  /** Every web address the workspace is served on; Google sends the browser back to the one the sign-in started on. */
  readonly origins: string[];
  private keys: JWTVerifyGetKey | null = null;
  private readonly box: SecretBox | null;

  constructor(config: ConfigService<Environment, true>, private readonly db: DataSource) {
    const sealing = config.get('GOOGLE_KEYS_ENCRYPTION_KEY', { infer: true }) as string | undefined;
    this.box = sealing ? new SecretBox(sealing) : null;
    this.clientId = config.get('GOOGLE_OAUTH_CLIENT_ID', { infer: true }) ?? null;
    this.clientSecret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', { infer: true }) ?? null;
    this.domain = config.get('GOOGLE_WORKSPACE_DOMAIN', { infer: true })?.toLowerCase() ?? null;
    this.base = (config.get('GOOGLE_OIDC_BASE', { infer: true }) ?? GOOGLE_OIDC).replace(/\/$/, '');
    this.origins = webOrigins({ WEB_ORIGIN: config.get('WEB_ORIGIN', { infer: true }) });
  }
  /** Whether the OAuth client and the company domain are set (Render's secret settings). */
  get configured() { return !!this.clientId && !!this.clientSecret && !!this.domain; }
  /** The main company's client (Render's settings), whether or not its switch is on. */
  get main(): OidcClient | null { return this.configured ? { connectionId: null, clientId: this.clientId!, clientSecret: this.clientSecret!, domain: this.domain! } : null; }
  /** The main company's client while its switch is on. */
  async mainOn() { return this.main && await signInAvailable(this.db, true) ? this.main : null; }

  /** MC connections whose sign-in may be used now (MC_SIGN_IN_READY), as clients; one whose secret doesn't open here is left out. */
  async mcClients(where = '', params: unknown[] = []): Promise<OidcClient[]> {
    if (!this.box) return [];
    const rows = await this.db.query(`SELECT id, domain, "oauthClientId", "oauthSecretCiphertext" FROM google_connections c WHERE ${MC_SIGN_IN_READY}${where} ORDER BY domain`, params) as
      { id: string; domain: string; oauthClientId: string; oauthSecretCiphertext: string }[];
    return rows.flatMap(row => {
      try { return [{ connectionId: row.id, clientId: row.oauthClientId, clientSecret: this.box!.open(row.oauthSecretCiphertext, GoogleSources.aad(row.id, row.domain, 'oauth')), domain: row.domain }]; }
      catch { return []; }
    });
  }
  /** The client for an email's domain while its sign-in is on: the main company's or that MC's; null for any other domain. */
  async forDomain(domain: string): Promise<OidcClient | null> {
    const key = domain.trim().toLowerCase();
    if (!key) return null;
    if (key === this.domain) return this.mainOn();
    return (await this.mcClients(' AND c.domain = $1', [key]))[0] ?? null;
  }
  /** The client a sign-in started with, while its sign-in is still on (null: the main company's). */
  async byConnection(id: string | null): Promise<OidcClient | null> {
    return id === null ? this.mainOn() : (await this.mcClients(' AND c.id = $1', [id]))[0] ?? null;
  }
  /** Every client whose sign-in is on: the main company's first. */
  async enabled(): Promise<OidcClient[]> {
    const main = await this.mainOn();
    return [...(main ? [main] : []), ...await this.mcClients()];
  }
  /** Where Google sends the browser back from a sign-in started on this web address (each one registered on the OAuth client). */
  redirectFor(origin: string | undefined) {
    // The boundary already let only listed origins make this request; anything else falls back to the first, where links point.
    return `${origin && this.origins.includes(origin) ? origin : this.origins[0]}/login/google`;
  }
  /** Every redirect URI to register on the OAuth client, one per web address. */
  get redirectUris() { return this.origins.map(origin => `${origin}/login/google`); }
  private get production() { return this.base === GOOGLE_OIDC; }
  private get endpoints() {
    return this.production
      ? { authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', keys: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['https://accounts.google.com', 'accounts.google.com'] }
      : { authorize: `${this.base}/o/oauth2/v2/auth`, token: `${this.base}/token`, keys: `${this.base}/certs`, issuers: [this.base] };
  }

  /** A new attempt: what the session keeps (state, nonce, PKCE verifier, redirect URI) and where the browser goes. */
  begin(redirectUri: string, loginHint?: string, client: OidcClient | null = this.main) {
    if (!client) throw new GoogleSignInError('NOT_SET_UP');
    const state = b64url(randomBytes(24)), nonce = b64url(randomBytes(24)), verifier = b64url(randomBytes(48));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const query = new URLSearchParams({ client_id: client.clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email',
      state, nonce, code_challenge: challenge, code_challenge_method: 'S256', hd: client.domain, prompt: 'select_account', ...(loginHint ? { login_hint: loginHint } : {}) });
    return { state, nonce, verifier, url: `${this.endpoints.authorize}?${query}` };
  }

  /** Exchanges the code (with the PKCE verifier and the same redirect URI) and checks the ID token; returns who Google says this is. */
  async finish(code: string, verifier: string, nonce: string, redirectUri: string, client: OidcClient | null = this.main): Promise<GoogleIdentity> {
    if (!client) throw new GoogleSignInError('NOT_SET_UP');
    let response: Response;
    try {
      response = await fetch(this.endpoints.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: client.clientId, client_secret: client.clientSecret, code_verifier: verifier }).toString() });
    } catch (error) { throw this.unreachable((error as { name?: string }).name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new GoogleSignInError(`TOKEN_HTTP_${response.status >= 500 ? '5XX' : response.status}`); }
    const answer = await response.json().catch(() => null) as { id_token?: unknown } | null;
    if (typeof answer?.id_token !== 'string') throw new GoogleSignInError('BAD_ANSWER');
    return this.check(answer.id_token, nonce, client);
  }

  /** The ID token, as OpenID Connect Core 3.1.3.7 asks: jose checks the signature, issuer, audience and times; we check the rest. */
  async check(token: string, nonce: string, client: OidcClient | null = this.main): Promise<GoogleIdentity> {
    if (!client) throw new GoogleSignInError('NOT_SET_UP');
    this.keys ??= this.keySet();
    let claims: JWTPayload;
    try {
      ({ payload: claims } = await jwtVerify(token, this.keys, { issuer: this.endpoints.issuers, audience: client.clientId, algorithms: ['RS256'], clockTolerance: CLOCK_SKEW_S, requiredClaims: ['sub', 'exp', 'iat'] }));
    } catch (error) { throw this.tokenError(error); }
    // The authorized party, whenever it's named, must be us (a token another client in the same Google project got is
    // refused), and with several audiences it must be named.
    if (claims.azp !== undefined && claims.azp !== client.clientId) throw new GoogleSignInError('BAD_AUDIENCE');
    if (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp === undefined) throw new GoogleSignInError('BAD_AUDIENCE');
    if (typeof claims.nonce !== 'string' || !this.equal(claims.nonce, nonce)) throw new GoogleSignInError('BAD_NONCE');
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new GoogleSignInError('BAD_TOKEN');
    if (typeof claims.email !== 'string' || claims.email_verified !== true) throw new GoogleSignInError('EMAIL_NOT_VERIFIED');
    // hd is present only for Google Workspace accounts, and is the account's primary domain: this client's own company.
    if (typeof claims.hd !== 'string' || claims.hd.toLowerCase() !== client.domain) throw new GoogleSignInError('OTHER_DOMAIN');
    return { issuer: this.endpoints.issuers[0], subject: claims.sub, email: claims.email.trim().toLowerCase() };
  }

  /** Google's signing keys. A key list that can't be fetched or read is Google being unreachable, never a bad token. */
  private keySet(): JWTVerifyGetKey {
    const remote = createRemoteJWKSet(new URL(this.endpoints.keys), { timeoutDuration: REQUEST_TIMEOUT_MS, cooldownDuration: 30_000, cacheMaxAge: 60 * 60_000 });
    return async (header, token) => {
      try { return await remote(header, token); }
      catch (error) {
        if (error instanceof joseErrors.JWKSNoMatchingKey || error instanceof joseErrors.JWKSMultipleMatchingKeys) throw error;
        throw new KeysUnreachable(error instanceof joseErrors.JWKSTimeout ? 'TIMEOUT' : 'NETWORK');
      }
    };
  }

  /** jose's failures as safe codes (never its message, which may quote the token). */
  private tokenError(error: unknown): GoogleSignInError {
    if (error instanceof KeysUnreachable) return this.unreachable(error.code);
    if (error instanceof joseErrors.JWTExpired) return new GoogleSignInError('EXPIRED');
    if (error instanceof joseErrors.JWTClaimValidationFailed) return new GoogleSignInError(error.claim === 'iss' ? 'BAD_ISSUER' : error.claim === 'aud' ? 'BAD_AUDIENCE' : 'BAD_TOKEN');
    if (error instanceof joseErrors.JWSSignatureVerificationFailed) return new GoogleSignInError('BAD_SIGNATURE');
    if (error instanceof joseErrors.JWKSNoMatchingKey) return new GoogleSignInError('UNKNOWN_KEY');
    if (error instanceof joseErrors.JWKSTimeout) return this.unreachable('TIMEOUT');
    if (error instanceof joseErrors.JOSEError) return new GoogleSignInError('BAD_TOKEN');
    return this.unreachable('NETWORK');
  }
  private unreachable(code: 'TIMEOUT' | 'NETWORK') {
    this.logger.warn(`Google sign-in could not reach Google: ${code}`);
    return new GoogleSignInError(code);
  }
  private equal(a: string, b: string) { return a.length === b.length && createHash('sha256').update(a).digest().equals(createHash('sha256').update(b).digest()); }
}
