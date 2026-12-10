import axios from 'axios';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';

const MURF_BASE_URL = 'https://api.murf.ai/v1/speech';

let voicesCache = {
  data: null,
  fetchedAt: 0,
};

const VOICE_CACHE_TTL_MS = 15 * 60 * 1000;

const requireMurfKey = () => {
  if (!env.murfApiKey) {
    throw new AppError(
      'Nexore Text-to-Speech is not configured. Please check your server configuration.',
      503,
      'MURF_NOT_CONFIGURED'
    );
  }
  return env.murfApiKey;
};

const mapMurfError = (error) => {
  if (error instanceof AppError) return error;

  const status = error?.response?.status;
  const apiMsg =
    error?.response?.data?.errorMessage ||
    error?.response?.data?.message ||
    error?.message ||
    'Nexore voice synthesis request failed.';

  if (status === 401 || status === 403) {
    return new AppError(
      'Invalid or unauthorized Nexore Text-to-Speech credentials.',
      401,
      'MURF_INVALID_KEY'
    );
  }
  if (status === 429) {
    return new AppError(
      'Nexore voice synthesis rate limit or character quota reached. Please wait and try again.',
      429,
      'MURF_RATE_LIMIT'
    );
  }

  return new AppError(`Nexore voice error: ${apiMsg}`, status && status >= 400 ? status : 502, 'MURF_ERROR');
};

export const fetchMurfVoices = async () => {
  const apiKey = requireMurfKey();
  const now = Date.now();

  if (voicesCache.data && now - voicesCache.fetchedAt < VOICE_CACHE_TTL_MS) {
    return voicesCache.data;
  }

  try {
    const response = await axios.get(`${MURF_BASE_URL}/voices`, {
      headers: {
        'api-key': apiKey,
        Accept: 'application/json',
      },
      timeout: 12000,
    });

    const rawVoices = Array.isArray(response.data) ? response.data : response.data?.voices || [];
    const normalized = rawVoices.map((v) => ({
      voiceId: v.voiceId,
      displayName: v.displayName || v.voiceId,
      locale: v.locale || 'en-US',
      gender: v.gender || 'Unknown',
      availableStyles: v.availableStyles || [],
      description: v.description || '',
    }));

    voicesCache = {
      data: normalized,
      fetchedAt: now,
    };

    return normalized;
  } catch (error) {
    throw mapMurfError(error);
  }
};

export const synthesizeWithMurf = async ({
  text,
  voiceId = 'en-US-natalie',
  format = 'MP3',
  pitch = 0,
  rate = 0,
}) => {
  const apiKey = requireMurfKey();

  if (!text || !text.trim()) {
    throw new AppError('Text is required for speech synthesis.', 400, 'VALIDATION_ERROR');
  }

  // Murf Gen 3 accepts concise segments cleanly; cap very long inputs cleanly
  const trimmedText = text.trim().slice(0, 3000);

  try {
    const response = await axios.post(
      `${MURF_BASE_URL}/generate`,
      {
        text: trimmedText,
        voiceId: voiceId || 'en-US-natalie',
        modelVersion: 'GEN3',
        format,
        channelType: 'MONO',
        ...(Number.isFinite(Number(pitch)) && Number(pitch) !== 0 ? { pitch: Number(pitch) } : {}),
        ...(Number.isFinite(Number(rate)) && Number(rate) !== 0 ? { rate: Number(rate) } : {}),
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        timeout: 30000,
      }
    );

    const data = response.data || {};
    let audioDataUrl = '';
    const audioUrl = data.audioFile || '';

    if (data.encodedAudio) {
      audioDataUrl = `data:audio/${format.toLowerCase() === 'wav' ? 'wav' : 'mpeg'};base64,${data.encodedAudio}`;
    } else if (audioUrl) {
      // Proxy-download audio buffer on the backend so browser audio playback & download never fail due to CORS
      try {
        const audioResponse = await axios.get(audioUrl, {
          responseType: 'arraybuffer',
          timeout: 20000,
        });
        const base64 = Buffer.from(audioResponse.data).toString('base64');
        audioDataUrl = `data:audio/${format.toLowerCase() === 'wav' ? 'wav' : 'mpeg'};base64,${base64}`;
      } catch {
        // Fallback to returning the direct Murf URL if proxy download fails
        audioDataUrl = audioUrl;
      }
    }

    if (!audioDataUrl) {
      throw new AppError('Nexore did not return an audio file or encoded audio.', 502, 'MURF_EMPTY_AUDIO');
    }

    return {
      audioDataUrl,
      audioUrl,
      voiceId: voiceId || 'en-US-natalie',
      audioLengthInSeconds: data.audioLengthInSeconds || null,
      format,
    };
  } catch (error) {
    throw mapMurfError(error);
  }
};
