import dotenv from 'dotenv';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first, fallback to server/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const parseNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  port: parseNumber(process.env.PORT, 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  serverUrl: process.env.SERVER_URL || 'http://localhost:5000',
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: parseNumber(process.env.SMTP_PORT, 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || 'Nexora AI <no-reply@nexora.ai>',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
  assemblyAiApiKey: process.env.ASSEMBLYAI_API_KEY || '',
  murfApiKey: process.env.MURF_API_KEY || '',
  uploadDir: process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'nexora-ai-uploads'),
  maxFileSize: parseNumber(process.env.MAX_FILE_SIZE, 10 * 1024 * 1024),
};

export const getIntegrationStatus = () => ({
  mongodb: Boolean(env.mongodbUri),
  jwt: Boolean(env.jwtSecret && env.jwtSecret.length >= 16),
  smtp: Boolean(env.smtpHost && env.smtpUser && env.smtpPass),
  groq: Boolean(env.groqApiKey),
  assemblyai: Boolean(env.assemblyAiApiKey),
  murf: Boolean(env.murfApiKey),
});

export const validateEnvOnStartup = () => {
  const status = getIntegrationStatus();
  const criticalMissing = [];

  if (!status.mongodb) {
    criticalMissing.push('MONGODB_URI (required for user accounts, conversations, and memory persistence)');
  }
  if (!status.jwt) {
    criticalMissing.push('JWT_SECRET (required for secure authentication cookies, min 16 characters)');
  }

  if (criticalMissing.length > 0) {
    console.error('\n[Startup Config Error] Missing critical environment variables:');
    criticalMissing.forEach((item) => console.error(`  - ${item}`));
    console.error('Copy example.env to .env and configure these variables before starting.\n');
  }

  const featureWarnings = [];
  if (!status.smtp) {
    featureWarnings.push('SMTP_HOST / SMTP_USER / SMTP_PASS -> Required for Email OTP verification');
  }
  if (!status.groq) {
    featureWarnings.push('GROQ_API_KEY -> Required for Chat, Document AI, Language AI text processing, and Code Review AI');
  }
  if (!status.assemblyAiApiKey && !status.assemblyai) {
    featureWarnings.push('ASSEMBLYAI_API_KEY -> Required for Microphone/Audio Speech-to-Text');
  }
  if (!status.murf) {
    featureWarnings.push('MURF_API_KEY -> Required for Text-to-Speech voice synthesis');
  }

  if (featureWarnings.length > 0) {
    console.warn('\n[Configuration Notice] Optional or feature-specific keys not configured:');
    featureWarnings.forEach((w) => console.warn(`  - ${w}`));
    console.warn('Endpoints relying on unconfigured keys will return clear setup instructions.\n');
  }

  return { status, hasCriticalMissing: criticalMissing.length > 0 };
};
