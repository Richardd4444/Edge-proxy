import { diffLines, formatConfig } from './diff';

interface DiffViewProps {
  before: unknown;
  after: unknown;
  label: string;
}

/** Muestra solo las líneas cambiadas con 2 líneas de contexto. Añadido/eliminado se indica con símbolo y texto oculto, no solo color. */
export function DiffView({ before, after, label }: DiffViewProps) {
  const lines = diffLines(formatConfig(before), formatConfig(after));
  const changed = lines.filter((l) => l.kind !== 'same').length;
  if (changed === 0) return <p>Sin diferencias.</p>;

  const visible = lines.map((line, i) =>
    line.kind !== 'same' || lines.slice(Math.max(0, i - 2), i + 3).some((l) => l.kind !== 'same'),
  );

  return (
    <>
      <p className="field__hint">
        {lines.filter((l) => l.kind === 'add').length} líneas añadidas, {lines.filter((l) => l.kind === 'del').length} eliminadas.
      </p>
      <pre className="diff" aria-label={label} tabIndex={0}>
        {lines.map((line, i) => {
          if (!visible[i]) return visible[i - 1] ? <span key={i} className="diff__line diff__line--same">…</span> : null;
          return (
            <span key={i} className={`diff__line diff__line--${line.kind}`}>
              {line.kind === 'add' ? <span className="visually-hidden">Añadido: </span> : null}
              {line.kind === 'del' ? <span className="visually-hidden">Eliminado: </span> : null}
              {line.text}
            </span>
          );
        })}
      </pre>
    </>
  );
}
