import fs from 'fs/promises';
import path from 'path';
import { createRequire } from 'module';
import mammoth from 'mammoth';

const require = createRequire(import.meta.url);
// Import pdf-parse/lib/pdf-parse.js directly to avoid its index.js test-file quirk
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

export const SUPPORTED_DOCUMENT_EXTENSIONS = new Set(['.pdf', '.docx', '.txt', '.md']);

export const SUPPORTED_CODE_EXTENSIONS = new Set([
  '.c',
  '.cpp',
  '.cc',
  '.cxx',
  '.h',
  '.hpp',
  '.java',
  '.py',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.html',
  '.htm',
  '.css',
  '.sql',
  '.php',
  '.go',
  '.txt',
]);

export const EXTENSION_TO_LANGUAGE = {
  '.c': 'c',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.cxx': 'cpp',
  '.h': 'c',
  '.hpp': 'cpp',
  '.java': 'java',
  '.py': 'python',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.html': 'html',
  '.htm': 'html',
  '.css': 'css',
  '.sql': 'sql',
  '.php': 'php',
  '.go': 'go',
  '.txt': 'plaintext',
};

export const safeUnlink = async (filePath) => {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore already deleted files
  }
};

export const extractTextFromDocument = async (filePath, originalName) => {
  const ext = path.extname(originalName || filePath).toLowerCase();

  if (!SUPPORTED_DOCUMENT_EXTENSIONS.has(ext)) {
    const err = new Error(
      `Unsupported document format "${ext || 'unknown'}". Supported formats are PDF, DOCX, TXT, and MD.`
    );
    err.statusCode = 400;
    err.code = 'UNSUPPORTED_FILE';
    throw err;
  }

  let extractedText = '';

  if (ext === '.pdf') {
    const buffer = await fs.readFile(filePath);
    const parsed = await pdfParse(buffer);
    extractedText = parsed?.text || '';
  } else if (ext === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    extractedText = result?.value || '';
  } else {
    extractedText = await fs.readFile(filePath, 'utf-8');
  }

  const normalized = extractedText
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) {
    const err = new Error(
      `No readable text could be extracted from "${originalName}". If this is a scanned/image-only PDF, OCR is required.`
    );
    err.statusCode = 422;
    err.code = 'EMPTY_DOCUMENT_TEXT';
    throw err;
  }

  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  return {
    text: normalized,
    wordCount,
    extension: ext,
  };
};

export const extractTextFromCodeFile = async (filePath, originalName) => {
  const ext = path.extname(originalName || filePath).toLowerCase();
  if (!SUPPORTED_CODE_EXTENSIONS.has(ext)) {
    const err = new Error(
      `Unsupported code file "${ext || 'unknown'}". Supported: C, C++, Java, Python, JS, TS, HTML, CSS, SQL, PHP, Go, TXT.`
    );
    err.statusCode = 400;
    err.code = 'UNSUPPORTED_FILE';
    throw err;
  }

  const content = await fs.readFile(filePath, 'utf-8');
  const cleaned = content.replace(/\u0000/g, '').replace(/\r\n/g, '\n');

  if (!cleaned.trim()) {
    const err = new Error(`Uploaded file "${originalName}" is empty.`);
    err.statusCode = 422;
    err.code = 'EMPTY_CODE_FILE';
    throw err;
  }

  return {
    code: cleaned,
    language: EXTENSION_TO_LANGUAGE[ext] || 'plaintext',
    extension: ext,
  };
};

export const chunkText = (text, maxChunkChars = 6000, overlapChars = 400) => {
  if (!text) return [];
  if (text.length <= maxChunkChars) return [text];

  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxChunkChars, text.length);

    if (end < text.length) {
      const lastParagraph = text.lastIndexOf('\n\n', end);
      const lastSentence = text.lastIndexOf('. ', end);
      if (lastParagraph > start + maxChunkChars * 0.5) {
        end = lastParagraph;
      } else if (lastSentence > start + maxChunkChars * 0.5) {
        end = lastSentence + 1;
      }
    }

    const slice = text.slice(start, end).trim();
    if (slice) chunks.push(slice);

    if (end >= text.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }

  return chunks;
};
