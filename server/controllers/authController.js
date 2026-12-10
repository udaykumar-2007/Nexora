import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { env, getIntegrationStatus } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { AUTH_COOKIE_NAME, getCookieOptions } from '../middleware/authMiddleware.js';
import { evaluatePassword } from '../utils/passwordValidator.js';
import { generateNumericOtp, hashOtp, verifyOtpHash } from '../utils/otpGenerator.js';
import { sendVerificationOtpEmail } from '../services/emailService.js';
import { getUserUsageStats } from '../utils/usageStats.js';

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  confirmPassword: z.string(),
});

const verifyOtpSchema = z.object({
  email: z.string().trim().email('Valid email is required.').toLowerCase(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits.'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.').toLowerCase(),
  password: z.string().min(1, 'Password is required.'),
});

const signAuthToken = (userId) => {
  if (!env.jwtSecret) {
    throw new AppError('JWT_SECRET is not configured on the server.', 500, 'CONFIG_MISSING');
  }
  return jwt.sign({ userId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
};

export const register = async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
    }

    const { name, email, password, confirmPassword } = parsed.data;
    if (password !== confirmPassword) {
      return next(new AppError('Passwords do not match.', 400, 'VALIDATION_ERROR'));
    }

    const passwordEval = evaluatePassword(password);
    if (!passwordEval.isValid) {
      return next(
        new AppError(
          `Password is too weak. Missing: ${passwordEval.errors.join(', ')}.`,
          400,
          'WEAK_PASSWORD',
          passwordEval
        )
      );
    }

    const existingUser = await User.findOne({ email });
    if (existingUser && existingUser.isVerified) {
      return next(new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS'));
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const otp = generateNumericOtp(6);
    const otpHash = hashOtp(otp, email);
    const otpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    let user = existingUser;
    if (user) {
      user.name = name;
      user.passwordHash = passwordHash;
      user.otpHash = otpHash;
      user.otpExpiresAt = otpExpiresAt;
      user.otpAttempts = 0;
      user.otpLastSentAt = new Date();
      await user.save();
    } else {
      user = await User.create({
        name,
        email,
        passwordHash,
        isVerified: false,
        otpHash,
        otpExpiresAt,
        otpAttempts: 0,
        otpLastSentAt: new Date(),
      });
    }

    await sendVerificationOtpEmail({
      to: email,
      name,
      otp,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });

    res.status(201).json({
      success: true,
      message: 'Verification OTP sent to your email. Please enter the 6-digit code to activate your account.',
      email,
      expiresInMinutes: OTP_EXPIRY_MINUTES,
      resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    next(error);
  }
};

export const verifyOtp = async (req, res, next) => {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
    }

    const { email, otp } = parsed.data;
    const user = await User.findOne({ email });

    if (!user) {
      return next(new AppError('No pending registration found for this email.', 404, 'USER_NOT_FOUND'));
    }

    if (user.isVerified) {
      return next(new AppError('This email is already verified. Please log in.', 400, 'ALREADY_VERIFIED'));
    }

    if (!user.otpHash || !user.otpExpiresAt) {
      return next(new AppError('No active OTP found. Please request a new verification code.', 400, 'OTP_MISSING'));
    }

    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      return next(
        new AppError('Maximum OTP verification attempts exceeded. Please request a new code.', 429, 'OTP_LOCKED')
      );
    }

    if (user.otpExpiresAt.getTime() < Date.now()) {
      return next(new AppError('Verification code has expired. Please request a new code.', 400, 'OTP_EXPIRED'));
    }

    const isMatch = verifyOtpHash(otp, user.otpHash, email);
    if (!isMatch) {
      user.otpAttempts += 1;
      await user.save();
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - user.otpAttempts);
      return next(
        new AppError(
          `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
          400,
          'INVALID_OTP'
        )
      );
    }

    user.isVerified = true;
    user.otpHash = null;
    user.otpExpiresAt = null;
    user.otpAttempts = 0;
    await user.save();

    const token = signAuthToken(user._id);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());

    res.json({
      success: true,
      message: 'Email verified successfully. Welcome to Nexora AI!',
      user: user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
};

export const resendOtp = async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !z.string().email().safeParse(email).success) {
      return next(new AppError('Please provide a valid email address.', 400, 'VALIDATION_ERROR'));
    }

    const user = await User.findOne({ email });
    if (!user) {
      return next(new AppError('No account found with this email address.', 404, 'USER_NOT_FOUND'));
    }
    if (user.isVerified) {
      return next(new AppError('This email is already verified. Please log in.', 400, 'ALREADY_VERIFIED'));
    }

    if (user.otpLastSentAt) {
      const elapsedSeconds = Math.floor((Date.now() - user.otpLastSentAt.getTime()) / 1000);
      if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
        const waitSeconds = RESEND_COOLDOWN_SECONDS - elapsedSeconds;
        return next(
          new AppError(
            `Please wait ${waitSeconds} seconds before requesting another verification code.`,
            429,
            'OTP_COOLDOWN',
            { retryAfterSeconds: waitSeconds }
          )
        );
      }
    }

    const otp = generateNumericOtp(6);
    user.otpHash = hashOtp(otp, email);
    user.otpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    await user.save();

    await sendVerificationOtpEmail({
      to: email,
      name: user.name,
      otp,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });

    res.json({
      success: true,
      message: 'A new verification OTP has been sent to your email.',
      resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
    }

    const { email, password } = parsed.data;
    const user = await User.findOne({ email });

    if (!user) {
      return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
    }

    if (!user.isVerified) {
      return next(
        new AppError(
          'Your email address has not been verified yet. Please verify with your OTP code.',
          403,
          'EMAIL_NOT_VERIFIED',
          { email: user.email }
        )
      );
    }

    const token = signAuthToken(user._id);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());

    res.json({
      success: true,
      message: 'Logged in successfully.',
      user: user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
};

export const logout = (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
    path: '/',
  });
  res.json({ success: true, message: 'Logged out successfully.' });
};

export const getMe = async (req, res, next) => {
  try {
    const usage = await getUserUsageStats(req.user._id);

    res.json({
      success: true,
      user: req.user.toSafeJSON(),
      usage,
      integrations: getIntegrationStatus(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(80).optional(),
      preferences: z
        .object({
          theme: z.enum(['dark', 'light']).optional(),
          defaultSourceLang: z.string().trim().max(40).optional(),
          defaultTargetLang: z.string().trim().max(40).optional(),
          preferredVoiceId: z.string().trim().max(80).optional(),
          autoPlayAudio: z.boolean().optional(),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return next(new AppError(parsed.error.errors[0].message, 400, 'VALIDATION_ERROR'));
    }

    const user = await User.findById(req.user._id);
    if (!user) return next(new AppError('User not found.', 404, 'USER_NOT_FOUND'));

    if (parsed.data.name) user.name = parsed.data.name;
    if (parsed.data.preferences) {
      user.preferences = {
        ...user.preferences.toObject(),
        ...parsed.data.preferences,
      };
    }

    await user.save();

    res.json({
      success: true,
      message: 'Settings updated successfully.',
      user: user.toSafeJSON(),
    });
  } catch (error) {
    next(error);
  }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmNewPassword } = req.body || {};

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      return next(new AppError('All password fields are required.', 400, 'VALIDATION_ERROR'));
    }

    if (newPassword !== confirmNewPassword) {
      return next(new AppError('New passwords do not match.', 400, 'VALIDATION_ERROR'));
    }

    const passwordEval = evaluatePassword(newPassword);
    if (!passwordEval.isValid) {
      return next(
        new AppError(
          `New password is too weak. Missing: ${passwordEval.errors.join(', ')}.`,
          400,
          'WEAK_PASSWORD',
          passwordEval
        )
      );
    }

    const user = await User.findById(req.user._id);
    const validCurrent = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!validCurrent) {
      return next(new AppError('Current password is incorrect.', 401, 'INVALID_CREDENTIALS'));
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    res.json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAccount = async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (!password) {
      return next(new AppError('Please enter your password to confirm account deletion.', 400, 'VALIDATION_ERROR'));
    }

    const user = await User.findById(req.user._id);
    if (!user) return next(new AppError('User not found.', 404, 'USER_NOT_FOUND'));

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      return next(new AppError('Incorrect password. Account deletion cancelled.', 401, 'INVALID_CREDENTIALS'));
    }

    await Promise.all([
      Message.deleteMany({ userId: user._id }),
      Conversation.deleteMany({ userId: user._id }),
      User.deleteOne({ _id: user._id }),
    ]);

    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
      path: '/',
    });

    res.json({
      success: true,
      message: 'Your account and all associated conversations have been permanently deleted.',
    });
  } catch (error) {
    next(error);
  }
};
