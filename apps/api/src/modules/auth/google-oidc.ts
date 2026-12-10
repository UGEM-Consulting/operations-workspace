import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GOOGLE_OIDC, webOrigins, type Environment } from '../../config/environment';

/**
 * Section 71 part 1, Sign in with Google (staff only): OpenID Connect's authorization code flow with PKCE (S256), state and
 * nonce, written with node:crypto as the service account's sign-in is (openid-client 6 is an ES module the API's test runner
 * can't load). Google's ID token is checked before anything is trusted: its RS256 signature against Google's published keys,
 * the issuer, the audience (our client), the expiry, the nonce, a verified email and the company domain (hd). Nothing
 * here keeps tokens: the ID token's claims are read once and dropped, and Google's access token is never used.
 */
export interface GoogleIdentity { issuer: string; subject: string; email: string }
/** Safe codes only, never Google's message, a token or an email. */
export class GoogleSignInError extends Error {
  constructor(readonly code: string) { super(code); }
}
const REQUEST_TIMEOUT_MS = 10_000;
/** How far apart our clock and Google's may be when reading exp and iat. */
const CLOCK_SKEW_S = 120;
/** Google's keys change every few weeks; they are fetched again after an hour or when a token names one we don't have. */
const KEYS_FRESH_MS = 60 * 60_000;
const b64url = (bytes: Buffer) => bytes.toString('base64url');

@Injectable()
export class GoogleOidc {
  private readonly logger = new Logger('GoogleSignIn');
  private readonly clientId: string | null;
  private readonly clientSecret: string | null;
  readonly domain: string | null;
  private readonly base: string;
  private readonly redirect: string;
  private keys: { at: number; byId: Map<string, JsonWebKey> } | null = null;

  constructor(config: ConfigService<Environment, true>) {
    this.clientId = config.get('GOOGLE_OAUTH_CLIENT_ID', { infer: true }) ?? null;
    this.clientSecret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', { infer: true }) ?? null;
    this.domain = config.get('GOOGLE_WORKSPACE_DOMAIN', { infer: true })?.toLowerCase() ?? null;
    this.base = (config.get('GOOGLE_OIDC_BASE', { infer: true }) ?? GOOGLE_OIDC).replace(/\/$/, '');
    // The first web origin is where generated links point (AGENTS.md); Google sends the browser back to its sign-in page.
    this.redirect = `${webOrigins({ WEB_ORIGIN: config.get('WEB_ORIGIN', { infer: true }) })[0]}/login/google`;
  }
  /** Whether the OAuth client and the company domain are set (Render's secret settings). */
  get configured() { return !!this.clientId && !!this.clientSecret && !!this.domain; }
  /** Where Google sends the browser back: registered on the OAuth client as its redirect URI. */
  get redirectUri() { return this.redirect; }
  private get production() { return this.base === GOOGLE_OIDC; }
  private get endpoints() {
    return this.production
      ? { authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', keys: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['https://accounts.google.com', 'accounts.google.com'] }
      : { authorize: `${this.base}/o/oauth2/v2/auth`, token: `${this.base}/token`, keys: `${this.base}/certs`, issuers: [this.base] };
  }

  /** A new attempt: what the session keeps (state, nonce, PKCE verifier) and where the browser goes. */
  begin(loginHint?: string) {
    if (!this.configured) throw new GoogleSignInError('NOT_SET_UP');
    const state = b64url(randomBytes(24)), nonce = b64url(randomBytes(24)), verifier = b64url(randomBytes(48));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const query = new URLSearchParams({ client_id: this.clientId!, redirect_uri: this.redirect, response_type: 'code', scope: 'openid email',
      state, nonce, code_challenge: challenge, code_challenge_method: 'S256', hd: this.domain!, prompt: 'select_account', ...(loginHint ? { login_hint: loginHint } : {}) });
    return { state, nonce, verifier, url: `${this.endpoints.authorize}?${query}` };
  }

  /** Exchanges the code (with the PKCE verifier) and checks the ID token; returns who Google says this is. */
  async finish(code: string, verifier: string, nonce: string): Promise<GoogleIdentity> {
    if (!this.configured) throw new GoogleSignInError('NOT_SET_UP');
    const response = await this.fetch(this.endpoints.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirect, client_id: this.clientId!, client_secret: this.clientSecret!, code_verifier: verifier }).toString() });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new GoogleSignInError(`TOKEN_HTTP_${response.status >= 500 ? '5XX' : response.status}`); }
    const answer = await response.json().catch(() => null) as { id_token?: unknown } | null;
    if (typeof answer?.id_token !== 'string') throw new GoogleSignInError('BAD_ANSWER');
    return this.check(answer.id_token, nonce);
  }

  /** The ID token's signature and claims, as OpenID Connect Core 3.1.3.7 asks. */
  async check(token: string, nonce: string): Promise<GoogleIdentity> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new GoogleSignInError('BAD_TOKEN');
    let header: { alg?: unknown; kid?: unknown }, claims: Record<string, unknown>;
    try { header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); }
    catch { throw new GoogleSignInError('BAD_TOKEN'); }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new GoogleSignInError('BAD_TOKEN');
    const key = await this.key(header.kid);
    let signed = false;
    try { signed = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(parts[2], 'base64url')); } catch { signed = false; }
    if (!signed) throw new GoogleSignInError('BAD_SIGNATURE');
    const now = Math.floor(Date.now() / 1000);
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (typeof claims.iss !== 'string' || !this.endpoints.issuers.includes(claims.iss)) throw new GoogleSignInError('BAD_ISSUER');
    if (!audience.includes(this.clientId) || (audience.length > 1 && claims.azp !== this.clientId)) throw new GoogleSignInError('BAD_AUDIENCE');
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < now || (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_S > now)) throw new GoogleSignInError('EXPIRED');
    if (typeof claims.nonce !== 'string' || !this.equal(claims.nonce, nonce)) throw new GoogleSignInError('BAD_NONCE');
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new GoogleSignInError('BAD_TOKEN');
    if (typeof claims.email !== 'string' || claims.email_verified !== true) throw new GoogleSignInError('EMAIL_NOT_VERIFIED');
    // hd is present only for Google Workspace accounts, and is the account's primary domain: the company's own.
    if (typeof claims.hd !== 'string' || claims.hd.toLowerCase() !== this.domain) throw new GoogleSignInError('OTHER_DOMAIN');
    return { issuer: this.endpoints.issuers[0], subject: claims.sub, email: claims.email.trim().toLowerCase() };
  }

  private equal(a: string, b: string) { return a.length === b.length && createHash('sha256').update(a).digest().equals(createHash('sha256').update(b).digest()); }

  /** Google's signing key by its id: kept an hour, fetched again once when a token names one we don't have. */
  private async key(id: string): Promise<JsonWebKey> {
    const fresh = this.keys && Date.now() - this.keys.at < KEYS_FRESH_MS;
    if (!fresh || !this.keys!.byId.has(id)) await this.loadKeys();
    const key = this.keys?.byId.get(id);
    if (!key) throw new GoogleSignInError('UNKNOWN_KEY');
    return key;
  }
  private async loadKeys() {
    const response = await this.fetch(this.endpoints.keys, {});
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new GoogleSignInError(`KEYS_HTTP_${response.status >= 500 ? '5XX' : response.status}`); }
    const answer = await response.json().catch(() => null) as { keys?: unknown } | null;
    if (!Array.isArray(answer?.keys)) throw new GoogleSignInError('BAD_ANSWER');
    const byId = new Map<string, JsonWebKey>();
    for (const item of answer.keys as Record<string, unknown>[]) {
      if (item && typeof item.kid === 'string' && item.kty === 'RSA' && typeof item.n === 'string' && typeof item.e === 'string') byId.set(item.kid, { kty: 'RSA', n: item.n, e: item.e });
    }
    this.keys = { at: Date.now(), byId };
  }
  private async fetch(url: string, init: RequestInit) {
    try { return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }); } catch (error) {
      const code = (error as { name?: string }).name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK';
      this.logger.warn(`Google sign-in could not reach Google: ${code}`);
      throw new GoogleSignInError(code);
    }
  }
}
