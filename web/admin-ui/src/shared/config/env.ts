// Configuración de build (Vite). No contiene secretos: el client_id de Cognito es público.

function read(name: string): string {
  const value: unknown = import.meta.env[name];
  return typeof value === 'string' ? value : '';
}

const apiMode = read('VITE_API_MODE') === 'http' ? 'http' : 'mock';
const authMode = read('VITE_AUTH_MODE') === 'cognito' ? 'cognito' : 'mock';

export const env = {
  apiMode,
  apiBaseUrl: read('VITE_API_BASE_URL').replace(/\/$/, ''),
  authMode,
  cognito: {
    domain: read('VITE_COGNITO_DOMAIN').replace(/\/$/, ''),
    clientId: read('VITE_COGNITO_CLIENT_ID'),
    redirectUri: read('VITE_COGNITO_REDIRECT_URI'),
    logoutUri: read('VITE_COGNITO_LOGOUT_URI'),
  },
} as const;
