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
import { getUserUsageStats } from '../utils/usageStats.js';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  confirmPassword: z.string(),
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
    if (existingUser) {
      return next(new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS'));
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      passwordHash,
      isVerified: true,
    });

    const token = signAuthToken(user._id);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());

    res.status(201).json({
      success: true,
      message: 'Account created successfully. Welcome to Nexora AI!',
      user: user.toSafeJSON(),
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
