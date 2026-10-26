import { useId } from 'react';

interface InheritToggleProps {
  dimension: string;
  inherit: boolean;
  onChange: (inherit: boolean) => void;
}

export function InheritToggle({ dimension, inherit, onChange }: InheritToggleProps) {
  const name = useId();
  return (
    <div className="checkbox-group" role="radiogroup" aria-label={`Origen de ${dimension}`}>
      <label className="checkbox">
        <input type="radio" name={name} checked={inherit} onChange={() => onChange(true)} />
        Heredar de la regla global
      </label>
      <label className="checkbox">
        <input type="radio" name={name} checked={!inherit} onChange={() => onChange(false)} />
        Definir para esta ruta
      </label>
    </div>
  );
}
