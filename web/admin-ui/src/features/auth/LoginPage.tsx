import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Alert } from '../../shared/components/Alert';
import { Button } from '../../shared/components/Button';
import { Field } from '../../shared/components/Field';
import { useAuth } from './AuthProvider';

function redirectTarget(state: unknown): string {
  if (typeof state !== 'object' || state === null) return '/rules';
  const { from } = state as Record<string, unknown>;
  // Solo rutas internas, para evitar redirecciones abiertas.
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/rules';
}

export function LoginPage() {
  const { session, mode, notice, loginWithPassword, beginRedirectLogin } = useAuth();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = 'Iniciar sesión · Edge Proxy';
    headingRef.current?.focus();
  }, []);

  if (session) return <Navigate to={redirectTarget(location.state)} replace />;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError('Escribe tu usuario y contraseña.');
      return;
    }
    try {
      loginWithPassword(username, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible iniciar sesión.');
    }
  }

  async function onRedirect() {
    setRedirecting(true);
    try {
      await beginRedirectLogin();
    } catch {
      setRedirecting(false);
      setError('No fue posible iniciar el inicio de sesión. Intenta de nuevo.');
    }
  }

  return (
    <main className="login-wrap">
      <div className="card login-card stack">
        <div>
          <p className="field__hint">Edge Proxy</p>
          <h1 ref={headingRef} tabIndex={-1}>Administración de reglas</h1>
        </div>
        {notice ? <Alert tone="info">{notice}</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}

        {mode === 'cognito' ? (
          <Button variant="primary" onClick={() => void onRedirect()} loading={redirecting}>
            Iniciar sesión
          </Button>
        ) : (
          <form className="stack" onSubmit={onSubmit} noValidate>
            <Alert tone="warning" title="Modo demostración">
              <p>Autenticación simulada. Usuarios: <code>admin</code> (edita) o <code>viewer</code> (solo lectura), con cualquier contraseña.</p>
            </Alert>
            <Field label="Usuario" required>
              {(control) => <input {...control} className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />}
            </Field>
            <Field label="Contraseña" required>
              {(control) => <input {...control} className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <Button type="submit" variant="primary">Iniciar sesión</Button>
          </form>
        )}
      </div>
    </main>
  );
}
