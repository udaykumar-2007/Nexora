const SPECIAL_CHARS_REGEX = /[@#$%!^&*]/;

export const evaluatePasswordStrength = (password = '') => {
  const checks = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecialChar: SPECIAL_CHARS_REGEX.test(password),
  };

  const satisfiedCount = Object.values(checks).filter(Boolean).length;

  let strength = 'Weak';
  let color = 'bg-rose-500';
  let textColor = 'text-rose-400';
  let percent = Math.max(12, satisfiedCount * 18);

  if (satisfiedCount === 5 && password.length >= 12) {
    strength = 'Very Strong';
    color = 'bg-emerald-500';
    textColor = 'text-emerald-400';
    percent = 100;
  } else if (satisfiedCount === 5) {
    strength = 'Strong';
    color = 'bg-cyan-500';
    textColor = 'text-cyan-400';
    percent = 82;
  } else if (satisfiedCount >= 3) {
    strength = 'Medium';
    color = 'bg-amber-500';
    textColor = 'text-amber-400';
    percent = 56;
  }

  return {
    isValid: satisfiedCount === 5,
    checks,
    strength,
    color,
    textColor,
    percent,
  };
};
