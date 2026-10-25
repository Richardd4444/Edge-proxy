import { env } from '../../shared/config/env';
import type { Role, Session } from './session';

// Cognito Hosted UI con Authorization Code + PKCE (sin client secret en el navegador).
// state y code_verifier viven en sessionStorage solo durante la redirección; los tokens, en memoria.

const PKCE_KEY = 'edge-admin.pkce';
const EDITOR_GROUP = 'edge-admin';
const VIEWER_GROUP = 'edge-viewer';

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export async function beginCognitoLogin(): Promise<void> {
  const state = randomString();
  const verifier = randomString();
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ state, verifier }));
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: env.cognito.clientId,
    redirect_uri: env.cognito.redirectUri,
    scope: 'openid email profile',
    state,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: 'S256',
  });
  window.location.assign(`${env.cognito.domain}/oauth2/authorize?${params.toString()}`);
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const part = token.split('.')[1] ?? '';
  const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
  const parsed: unknown = JSON.parse(json);
  return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
}

function roleFromGroups(groups: unknown): Role | null {
  if (!Array.isArray(groups)) return null;
  if (groups.includes(EDITOR_GROUP)) return 'editor';
  if (groups.includes(VIEWER_GROUP)) return 'viewer';
  return null;
}

export async function completeCognitoLogin(search: string): Promise<Session> {
  const params = new URLSearchParams(search);
  const stored = sessionStorage.getItem(PKCE_KEY);
  sessionStorage.removeItem(PKCE_KEY);
  const pkce: unknown = stored ? JSON.parse(stored) : null;
  const { state, verifier } = (typeof pkce === 'object' && pkce !== null ? pkce : {}) as Record<string, unknown>;

  if (params.get('error')) throw new Error('El proveedor de identidad rechazó el inicio de sesión.');
  const code = params.get('code');
  if (!code || typeof verifier !== 'string' || params.get('state') !== state) {
    throw new Error('La respuesta de inicio de sesión no es válida. Intenta de nuevo.');
  }

  const response = await fetch(`${env.cognito.domain}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: env.cognito.clientId,
      redirect_uri: env.cognito.redirectUri,
      code,
      code_verifier: verifier,
    }),
  });
  if (!response.ok) throw new Error('No fue posible completar el inicio de sesión.');
  const tokens: unknown = await response.json();
  const { id_token: idToken, access_token: accessToken, expires_in: expiresIn } = tokens as Record<string, unknown>;
  if (typeof idToken !== 'string' || typeof accessToken !== 'string') {
    throw new Error('No fue posible completar el inicio de sesión.');
  }

  // Solo se lee el payload para la UI; la firma la verifica el Admin API.
  const claims = decodeJwtPayload(idToken);
  const role = roleFromGroups(claims['cognito:groups']);
  if (!role) throw new Error('Tu usuario no tiene acceso a la administración del Edge Proxy.');
  const username = typeof claims.email === 'string' ? claims.email : String(claims['cognito:username'] ?? 'usuario');

  return {
    username,
    role,
    accessToken,
    expiresAt: Date.now() + (typeof expiresIn === 'number' ? expiresIn : 3600) * 1000,
  };
}

export function cognitoLogoutUrl(): string {
  const params = new URLSearchParams({ client_id: env.cognito.clientId, logout_uri: env.cognito.logoutUri });
  return `${env.cognito.domain}/logout?${params.toString()}`;
}
