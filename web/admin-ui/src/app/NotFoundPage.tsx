import { Link } from 'react-router-dom';
import { PageHeader } from '../shared/components/PageHeader';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Página no encontrada" />
      <p>La dirección no existe. <Link to="/rules">Ir a reglas</Link></p>
    </>
  );
}
