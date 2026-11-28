import { useState } from 'react';
import { Check, Circle, Eye, EyeOff } from 'lucide-react';

/** Password field with a show/hide toggle. Accepts the same props as <input>. */
export default function PasswordInput({ className = '', ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className={`${className} pr-11`} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** Live checklist of the password rules enforced by the server. */
export function PasswordChecklist({ password, confirm }) {
  const rules = [['8 or more characters', password.length >= 8], ['Contains a letter', /[A-Za-z]/.test(password)], ['Contains a number', /\d/.test(password)],
    ['Both passwords match', password.length > 0 && password === confirm]];
  return (
    <ul className="grid gap-1 text-xs sm:grid-cols-2" aria-label="Password requirements">
      {rules.map(([t, ok]) => (
        <li key={t} className={`flex items-center gap-1.5 ${ok ? 'text-emerald-700' : 'text-slate-500'}`}>
          {ok ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}{t}<span className="sr-only">{ok ? ' (met)' : ' (not met)'}</span>
        </li>
      ))}
    </ul>
  );
}
