import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthProvider';
import { Badge } from '../shared/components/Badge';
import { env } from '../shared/config/env';

const NAV = [
  { to: '/rules', label: 'Reglas' },
  { to: '/simulator', label: 'Simulador' },
  { to: '/versions', label: 'Versiones' },
  { to: '/status', label: 'Estado' },
];

export function AppLayout() {
  const { session, logout } = useAuth();
  return (
    <>
      <a className="skip-link" href="#main">Saltar al contenido</a>
      <header className="app-header">
        <div className="app-header__inner">
          <NavLink to="/rules" className="app-header__brand">
            Edge Proxy<small>Administración</small>
          </NavLink>
          <div className="app-header__user">
            {env.apiMode === 'mock' ? <Badge tone="warning">Datos de demostración</Badge> : null}
            <span>
              {session?.username} <span className="visually-hidden">rol</span>({session?.role === 'editor' ? 'editor' : 'solo lectura'})
            </span>
            <button type="button" className="btn btn--on-dark btn--small" onClick={() => logout()}>
              Cerrar sesión
            </button>
          </div>
          <nav className="app-nav" aria-label="Principal">
            <ul>
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to}>{item.label}</NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" className="app-main">
        <Outlet />
      </main>
    </>
  );
}
