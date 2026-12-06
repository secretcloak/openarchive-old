import { useId, useState } from 'react';
import Icon from './Icon.jsx';

/** Labelled input with hint and error wired up for screen readers (NFR-07). */
export default function Field({ label, hint, error, type = 'text', optional, ...props }) {
  const id = useId();
  const [show, setShow] = useState(false);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const isPassword = type === 'password';
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      <div className={isPassword ? 'password-wrap' : undefined}>
        <input id={id} type={isPassword && show ? 'text' : type} aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy} {...props} />
        {isPassword && (
          <button type="button" className="password-toggle" onClick={() => setShow((s) => !s)}
            aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
            <Icon name={show ? 'eyeOff' : 'eye'} />
          </button>
        )}
      </div>
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
