import { AssemblyAI } from 'assemblyai';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';

let cachedClient = null;

const getClient = () => {
  if (!env.assemblyAiApiKey) {
    throw new AppError(
      'Nexore Speech-to-Text is not configured. Please check your server configuration.',
      503,
      'ASSEMBLYAI_NOT_CONFIGURED'
    );
  }
  if (!cachedClient) {
    cachedClient = new AssemblyAI({ apiKey: env.assemblyAiApiKey });
  }
  return cachedClient;
};

export const transcribeAudioFile = async (filePath, { languageCode = 'auto' } = {}) => {
  const client = getClient();

  try {
    const params = {
      audio: filePath,
      speech_models: ['universal-3-pro', 'universal-2'],
    };

    if (!languageCode || languageCode === 'auto') {
      params.language_detection = true;
    } else {
      params.language_code = languageCode;
    }

    const transcript = await client.transcripts.transcribe(params);

    if (transcript.status === 'error') {
      throw new AppError(
        `Nexore transcription failed: ${transcript.error || 'Unknown transcription error.'}`,
        502,
        'ASSEMBLYAI_ERROR'
      );
    }

    if (!transcript.text || !transcript.text.trim()) {
      throw new AppError(
        'No speech was detected in the audio recording. Please speak clearly and try again.',
        422,
        'EMPTY_TRANSCRIPTION'
      );
    }

    return {
      text: transcript.text.trim(),
      detectedLanguage: transcript.language_code || languageCode || 'unknown',
      confidence: transcript.confidence ?? null,
      audioDuration: transcript.audio_duration ?? null,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;

    const msg = error?.message || 'Nexore transcription request failed.';
    if (/401|unauthorized|invalid.*api/i.test(msg)) {
      throw new AppError(
        'Invalid Nexore Speech-to-Text credentials. Please check your server configuration.',
        401,
        'ASSEMBLYAI_INVALID_KEY'
      );
    }

    throw new AppError(`Nexore transcription error: ${msg}`, 502, 'ASSEMBLYAI_ERROR');
  }
};
