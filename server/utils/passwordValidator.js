const SPECIAL_CHARS_REGEX = /[@#$%!^&*]/;

export const evaluatePassword = (password = '') => {
  const checks = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecialChar: SPECIAL_CHARS_REGEX.test(password),
  };

  const satisfiedCount = Object.values(checks).filter(Boolean).length;
  const bonusLength = password.length >= 12 ? 1 : 0;
  const totalScore = satisfiedCount + bonusLength;

  let strength = 'Weak';
  if (satisfiedCount === 5 && password.length >= 12) {
    strength = 'Very Strong';
  } else if (satisfiedCount === 5) {
    strength = 'Strong';
  } else if (satisfiedCount >= 3) {
    strength = 'Medium';
  }

  const errors = [];
  if (!checks.minLength) errors.push('At least 8 characters');
  if (!checks.hasUppercase) errors.push('One uppercase letter');
  if (!checks.hasLowercase) errors.push('One lowercase letter');
  if (!checks.hasNumber) errors.push('One number');
  if (!checks.hasSpecialChar) errors.push('One special character (@ # $ % ! ^ & *)');

  return {
    isValid: satisfiedCount === 5,
    checks,
    strength,
    score: totalScore,
    errors,
  };
};
