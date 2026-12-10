import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';

let cachedTransporter = null;

const getTransporter = () => {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    throw new AppError(
      'Email verification service is not configured. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in your .env file.',
      503,
      'SMTP_NOT_CONFIGURED'
    );
  }

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }

  return cachedTransporter;
};

export const sendVerificationOtpEmail = async ({ to, name, otp, expiresMinutes = 10 }) => {
  const transporter = getTransporter();

  const html = `
    <div style="font-family: 'Inter', Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #0B0D12; color: #F8FAFC; padding: 32px; border-radius: 16px; border: 1px solid #1E293B;">
      <div style="display: flex; align-items: center; margin-bottom: 24px;">
        <span style="font-size: 20px; font-weight: 700; color: #8B5CF6;">Nexora AI</span>
      </div>
      <h2 style="margin: 0 0 12px; font-size: 22px; color: #F8FAFC;">Verify your email address</h2>
      <p style="margin: 0 0 20px; color: #94A3B8; font-size: 15px; line-height: 1.6;">
        Hi ${name || 'there'}, welcome to Nexora AI. Use the verification code below to activate your account:
      </p>
      <div style="background: #171D29; border: 1px solid #8B5CF6; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
        <span style="font-family: monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #F8FAFC;">${otp}</span>
      </div>
      <p style="margin: 0 0 8px; color: #94A3B8; font-size: 13px;">
        This code expires in <strong style="color: #F8FAFC;">${expiresMinutes} minutes</strong>.
      </p>
      <p style="margin: 0; color: #64748B; font-size: 12px;">
        If you did not create a Nexora AI account, you can safely ignore this email.
      </p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: env.emailFrom,
      to,
      subject: `${otp} is your Nexora AI verification code`,
      text: `Hi ${name || 'there'}, your Nexora AI verification code is ${otp}. It expires in ${expiresMinutes} minutes.`,
      html,
    });
  } catch (error) {
    throw new AppError(
      `Failed to send verification email via SMTP (${error.message}). Check your SMTP configuration in .env.`,
      502,
      'EMAIL_SEND_FAILED'
    );
  }
};
