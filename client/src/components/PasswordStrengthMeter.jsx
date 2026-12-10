import { CheckCircle2, Circle } from 'lucide-react';
import { evaluatePasswordStrength } from '../utils/passwordUtils.js';

const RULES = [
  { key: 'minLength', label: 'At least 8 characters' },
  { key: 'hasUppercase', label: 'One uppercase letter (A-Z)' },
  { key: 'hasLowercase', label: 'One lowercase letter (a-z)' },
  { key: 'hasNumber', label: 'One number (0-9)' },
  { key: 'hasSpecialChar', label: 'One special character (@ # $ % ! ^ & *)' },
];

export default function PasswordStrengthMeter({ password }) {
  if (!password) return null;

  const { checks, strength, color, textColor, percent } = evaluatePasswordStrength(password);

  return (
    <div className="mt-2.5 p-3 rounded-xl bg-slate-100/80 dark:bg-[#121722] border border-slate-200 dark:border-white/10 space-y-2.5">
      <div className="flex items-center justify-between text-xs font-medium">
        <span className="text-slate-500 dark:text-slate-400">Password strength</span>
        <span className={textColor}>{strength}</span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 rounded-full ${color}`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
        {RULES.map((rule) => {
          const passed = checks[rule.key];
          return (
            <li
              key={rule.key}
              className={`flex items-center gap-1.5 text-xs transition-colors ${
                passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {passed ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Circle className="w-3.5 h-3.5 shrink-0 opacity-50" />
              )}
              <span>{rule.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
