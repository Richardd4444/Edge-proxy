import { Field } from '../../../shared/components/Field';
import { IP_MODE_LABEL } from '../model/describe';
import type { FieldErrors, IpFormValues } from '../model/form';
import { IP_MODES, type IpMode } from '../model/types';

interface IpFieldsProps {
  values: IpFormValues;
  errors: FieldErrors;
  onChange: (values: IpFormValues) => void;
}

const LIST_HINT = 'Una IP o CIDR por línea (IPv4 o IPv6), p. ej. 203.0.113.0/24 o 2001:db8::/32.';

export function IpFields({ values, errors, onChange }: IpFieldsProps) {
  return (
    <div className="stack">
      <Field label="Modo" required hint="deny siempre gana sobre allow.">
        {(control) => (
          <select
            {...control}
            className="select"
            value={values.mode}
            onChange={(e) => onChange({ ...values, mode: e.target.value as IpMode })}
          >
            {IP_MODES.map((mode) => (
              <option key={mode} value={mode}>{IP_MODE_LABEL[mode]}</option>
            ))}
          </select>
        )}
      </Field>
      <div className="form-grid">
        <Field label="Lista deny" hint={LIST_HINT} error={errors['ip.deny']}>
          {(control) => (
            <textarea
              {...control}
              className="textarea"
              value={values.denyText}
              disabled={values.mode === 'off'}
              spellCheck={false}
              onChange={(e) => onChange({ ...values, denyText: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Lista allow"
          hint={values.mode === 'allowlist' ? LIST_HINT : 'Solo se usa en modo allowlist.'}
          error={errors['ip.allow']}
          required={values.mode === 'allowlist'}
        >
          {(control) => (
            <textarea
              {...control}
              className="textarea"
              value={values.allowText}
              disabled={values.mode !== 'allowlist'}
              spellCheck={false}
              onChange={(e) => onChange({ ...values, allowText: e.target.value })}
            />
          )}
        </Field>
      </div>
    </div>
  );
}
