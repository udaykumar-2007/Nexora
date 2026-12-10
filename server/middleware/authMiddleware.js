import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from './errorMiddleware.js';

export const AUTH_COOKIE_NAME = 'nexora_token';

export const getCookieOptions = () => ({
  httpOnly: true,
  secure: env.nodeEnv === 'production',
  sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
});

export const protect = async (req, res, next) => {
  try {
    let token = req.cookies?.[AUTH_COOKIE_NAME];

    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return next(new AppError('Authentication required. Please log in.', 401, 'UNAUTHORIZED'));
    }

    if (!env.jwtSecret) {
      return next(new AppError('JWT_SECRET is not configured on the server.', 500, 'CONFIG_MISSING'));
    }

    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(decoded.userId).select('-passwordHash -otpHash');

    if (!user) {
      return next(new AppError('Account not found. Please log in again.', 401, 'UNAUTHORIZED'));
    }

    if (!user.isVerified) {
      return next(
        new AppError('Please verify your email address before accessing this workspace.', 403, 'EMAIL_NOT_VERIFIED')
      );
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};
