import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { canEdit } from './session';
import { Alert } from '../../shared/components/Alert';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

/** Oculta pantallas de edición a usuarios de solo lectura. La autorización real la aplica el Admin API. */
export function RequireEditor({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  if (!canEdit(session)) {
    return <Alert tone="warning" title="Acceso de solo lectura">Tu rol no permite modificar reglas. Pide acceso al grupo de administradores.</Alert>;
  }
  return <>{children}</>;
}
