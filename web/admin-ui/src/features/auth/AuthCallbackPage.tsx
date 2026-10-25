import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../../shared/components/Alert';
import { LoadingState } from '../../shared/components/States';
import { useAuth } from './AuthProvider';

export function AuthCallbackPage() {
  const { completeRedirectLogin } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // El código de autorización es de un solo uso: evita el doble efecto de StrictMode.
    if (started.current) return;
    started.current = true;
    completeRedirectLogin(window.location.search)
      .then(() => navigate('/rules', { replace: true }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'No fue posible iniciar sesión.'));
  }, [completeRedirectLogin, navigate]);

  return (
    <main className="login-wrap">
      <div className="card login-card">
        {error ? (
          <Alert tone="danger" title="No se pudo iniciar sesión">
            <p>{error}</p>
            <Link to="/login">Volver a intentar</Link>
          </Alert>
        ) : (
          <LoadingState label="Completando inicio de sesión…" />
        )}
      </div>
    </main>
  );
}
