import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordField({ id, name, label, value, onChange, autoComplete, error, invalid }) {
  const [visible, setVisible] = useState(false);
  const errorId = id + '-error';
  const action = (visible ? 'Hide ' : 'Show ') + label.replace(/:$/, '').toLowerCase();

  return <div className="form-group auth-password-group">
    <label htmlFor={id}>{label}</label>
    <div className="auth-password-control">
      <input
        type={visible ? 'text' : 'password'}
        id={id}
        name={name}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={invalid || undefined}
        required
      />
      <button type="button" className="auth-password-toggle" aria-label={action} title={action}
        aria-controls={id} aria-pressed={visible} onClick={() => setVisible(current => !current)}>
        {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
      </button>
    </div>
    {error && <small id={errorId} className="error-message auth-password-error form-error" role="alert">{error}</small>}
  </div>;
}
