import crypto from 'crypto';
import { env } from '../config/env.js';

const getOtpSecret = () => env.jwtSecret || 'nexora-fallback-otp-secret';

export const generateNumericOtp = (digits = 6) => {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits - 1;
  return String(crypto.randomInt(min, max + 1));
};

export const hashOtp = (otp, email = '') => {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`${email.toLowerCase().trim()}:${String(otp).trim()}`)
    .digest('hex');
};

export const verifyOtpHash = (otp, storedHash, email = '') => {
  if (!otp || !storedHash) return false;
  const candidateHash = hashOtp(otp, email);
  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (candidateBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
};
