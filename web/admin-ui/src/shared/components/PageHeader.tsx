import { useEffect, useRef, type ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}

/** Título de página: actualiza document.title y mueve el foco al h1 al navegar (lectores de pantalla). */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} · Edge Proxy`;
    headingRef.current?.focus();
  }, [title]);

  return (
    <div className="page-header">
      <div>
        <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        {description ? <p className="page-header__desc">{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </div>
  );
}
