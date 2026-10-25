import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { env } from '../../shared/config/env';
import { beginCognitoLogin, cognitoLogoutUrl, completeCognitoLogin } from './cognitoAuth';
import { clearMockSession, mockLogin, restoreMockSession } from './mockAuth';
import type { Session } from './session';

interface AuthContextValue {
  session: Session | null;
  mode: 'mock' | 'cognito';
  /** Mensaje para la pantalla de login (p. ej. sesión expirada). */
  notice: string | null;
  loginWithPassword(username: string, password: string): void;
  beginRedirectLogin(): Promise<void>;
  completeRedirectLogin(search: string): Promise<void>;
  logout(reason?: string): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children, initialSession }: { children: ReactNode; initialSession?: Session }) {
  const [session, setSession] = useState<Session | null>(
    () => initialSession ?? (env.authMode === 'mock' ? restoreMockSession() : null),
  );
  const [notice, setNotice] = useState<string | null>(null);

  const logout = useCallback((reason?: string) => {
    setSession(null);
    setNotice(reason ?? null);
    if (env.authMode === 'mock') clearMockSession();
    else if (!reason) window.location.assign(cognitoLogoutUrl());
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      mode: env.authMode,
      notice,
      loginWithPassword(username, password) {
        setSession(mockLogin(username, password));
        setNotice(null);
      },
      beginRedirectLogin: beginCognitoLogin,
      async completeRedirectLogin(search) {
        setSession(await completeCognitoLogin(search));
        setNotice(null);
      },
      logout,
    }),
    [session, notice, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
