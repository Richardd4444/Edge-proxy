import type { Session } from './session';

// Autenticación ficticia SOLO para desarrollo/demos (VITE_AUTH_MODE=mock). No protege nada:
// la autorización real la aplica el Admin API con los grupos de Cognito.

const STORAGE_KEY = 'edge-admin.mock-session';
const DEMO_USERS: Record<string, Session['role']> = { admin: 'editor', viewer: 'viewer' };

export function mockLogin(username: string, password: string): Session {
  const role = DEMO_USERS[username.trim().toLowerCase()];
  if (!role || password.length === 0) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  const session: Session = { username: username.trim().toLowerCase(), role, accessToken: null, expiresAt: Date.now() + 8 * 3_600_000 };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ username: session.username, role }));
  } catch {
    // Sin storage disponible: la sesión vive solo en memoria.
  }
  return session;
}

export function restoreMockSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { username } = parsed as Record<string, unknown>;
    const role = typeof username === 'string' ? DEMO_USERS[username] : undefined;
    return role && typeof username === 'string'
      ? { username, role, accessToken: null, expiresAt: Date.now() + 8 * 3_600_000 }
      : null;
  } catch {
    return null;
  }
}

export function clearMockSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignorado: nada que limpiar.
  }
}
