import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';
import { AppError } from './errorMiddleware.js';
import { SUPPORTED_CODE_EXTENSIONS, SUPPORTED_DOCUMENT_EXTENSIONS } from '../utils/fileParser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadRoot = path.resolve(__dirname, '..', env.uploadDir);

if (!fs.existsSync(uploadRoot)) {
  fs.mkdirSync(uploadRoot, { recursive: true });
}

const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.wav',
  '.webm',
  '.ogg',
  '.m4a',
  '.flac',
  '.aac',
  '.mp4',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadRoot);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

const createFilteredUpload = (allowedExtensions, label) =>
  multer({
    storage,
    limits: {
      fileSize: env.maxFileSize,
      files: 5,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!allowedExtensions.has(ext)) {
        return cb(
          new AppError(
            `Unsupported ${label} file type "${ext || 'unknown'}". Allowed: ${Array.from(allowedExtensions).join(', ')}`,
            400,
            'UNSUPPORTED_FILE'
          )
        );
      }
      cb(null, true);
    },
  });

export const uploadDocuments = createFilteredUpload(SUPPORTED_DOCUMENT_EXTENSIONS, 'document');
export const uploadCode = createFilteredUpload(SUPPORTED_CODE_EXTENSIONS, 'code');
export const uploadAudio = createFilteredUpload(SUPPORTED_AUDIO_EXTENSIONS, 'audio');
export const uploadRootPath = uploadRoot;
