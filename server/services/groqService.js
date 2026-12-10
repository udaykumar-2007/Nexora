import Groq from 'groq-sdk';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';

let cachedClient = null;
let resolvedFallbackModel = null;

const NON_CHAT_MODEL_PATTERN = /whisper|guard|orpheus|tts|embed|vision-preview/i;
const PREFERRED_FALLBACK_MODELS = [
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

const SYSTEM_PROMPTS = {
  general: `You are Nexora AI, an intelligent, accurate, and concise AI workspace assistant.
- Answer clearly using clean Markdown formatting when helpful.
- Use conversation history accurately for follow-up questions.
- Never invent facts or claim capabilities you do not have.`,

  document: `You are Nexora AI's Document Analysis specialist.
- Ground every answer strictly in the provided document content.
- Never fabricate quotes, dates, names, numbers, or facts not present in the document.
- If the document does not contain the answer to a user's question, explicitly state that the information is not found in the uploaded document.
- Format structured outputs (outlines, Q&A, entities, comparisons) cleanly in Markdown.`,

  language: `You are Nexora AI's Multilingual Language specialist.
- Preserve original meaning, tone, and nuance accurately during translations and rewrites.
- When asked to "Explain in Simple English", replace difficult vocabulary with everyday words, use short clear sentences, avoid unnecessary jargon, and briefly explain unavoidable technical terms.
- Output clean, directly usable text unless explanations or word definitions were specifically requested.`,

  code: `You are Nexora AI's Senior Code Review & Optimization Engineer.
- Analyze code strictly as static text (never assume runtime environment beyond what is visible).
- Identify syntax errors, logical bugs, runtime hazards, security vulnerabilities, code duplication, naming improvements, and Big-O time/space complexity.
- Always reference the provided code or previously optimized code accurately across follow-up turns.`,
};

const getGroqClient = () => {
  if (!env.groqApiKey) {
    throw new AppError(
      'Nexore AI is not configured. Please check your server configuration.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }
  if (!cachedClient) {
    cachedClient = new Groq({ apiKey: env.groqApiKey });
  }
  return cachedClient;
};

export const getSystemPrompt = (moduleType = 'general') => {
  return SYSTEM_PROMPTS[moduleType] || SYSTEM_PROMPTS.general;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isModelUnavailableError = (error) => {
  const status = error?.status || error?.statusCode;
  const rawMsg = error?.error?.error?.message || error?.message || '';
  return status === 404 || /model.*not found|decommissioned|does not exist|do not have access/i.test(rawMsg);
};

const resolveAvailableChatModel = async (client, failedModel) => {
  if (resolvedFallbackModel && resolvedFallbackModel !== failedModel) {
    return resolvedFallbackModel;
  }
  try {
    const list = await client.models.list();
    const activeIds = (list?.data || [])
      .map((m) => m.id)
      .filter((id) => id && id !== failedModel && !NON_CHAT_MODEL_PATTERN.test(id));

    for (const preferred of PREFERRED_FALLBACK_MODELS) {
      if (activeIds.includes(preferred)) {
        resolvedFallbackModel = preferred;
        console.warn(`[GroqService] Model "${failedModel}" unavailable; auto-switched to "${preferred}".`);
        return preferred;
      }
    }

    if (activeIds.length > 0) {
      resolvedFallbackModel = activeIds[0];
      console.warn(`[GroqService] Model "${failedModel}" unavailable; auto-switched to "${activeIds[0]}".`);
      return activeIds[0];
    }
  } catch {
    // Ignore model listing failure and fall back to standard error mapping
  }
  return null;
};

const mapGroqError = (error, attemptedModel = env.groqModel) => {
  if (error instanceof AppError) return error;

  const status = error?.status || error?.statusCode;
  const rawMsg = error?.error?.error?.message || error?.message || 'Nexore AI request failed.';

  if (status === 401) {
    return new AppError(
      'Invalid Nexore AI credentials. Please check your server configuration.',
      401,
      'GROQ_INVALID_KEY'
    );
  }
  if (status === 429) {
    return new AppError(
      'Nexore AI rate limit reached. Please wait a few moments and try again.',
      429,
      'GROQ_RATE_LIMIT'
    );
  }
  if (isModelUnavailableError(error)) {
    return new AppError(
      `Configured Nexore model "${attemptedModel}" is unavailable. Please check your server configuration.`,
      400,
      'GROQ_MODEL_ERROR'
    );
  }
  if (error?.code === 'ENOTFOUND' || error?.code === 'ECONNRESET' || /network|fetch/i.test(rawMsg)) {
    return new AppError(
      'Network error while connecting to Nexore AI. Please check your internet connection.',
      503,
      'GROQ_NETWORK_ERROR'
    );
  }

  return new AppError(`Nexore AI error: ${rawMsg}`, status && status >= 400 ? status : 502, 'GROQ_ERROR');
};

export const generateCompletion = async ({
  messages,
  moduleType = 'general',
  model = env.groqModel,
  temperature = 0.4,
  maxTokens = 2048,
  jsonMode = false,
  systemOverride = null,
}) => {
  const client = getGroqClient();
  const systemMessage = {
    role: 'system',
    content: systemOverride || getSystemPrompt(moduleType),
  };

  let activeModel = resolvedFallbackModel || model || env.groqModel;

  let lastError = null;
  for (let attempt = 0; attempt <= 2; attempt += 1) {
    // Reasoning models (e.g. gpt-oss) spend reasoning tokens out of max_completion_tokens
    const effectiveMaxTokens = /gpt-oss/i.test(activeModel)
      ? Math.max(maxTokens, 2048)
      : maxTokens;

    const payload = {
      model: activeModel,
      messages: [systemMessage, ...messages],
      temperature,
      max_completion_tokens: effectiveMaxTokens,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    };

    try {
      const completion = await client.chat.completions.create(payload);
      const content = completion?.choices?.[0]?.message?.content?.trim();

      if (!content) {
        throw new AppError('Nexore AI returned an empty response. Please try again.', 502, 'GROQ_EMPTY_RESPONSE');
      }

      return {
        content,
        model: completion.model || payload.model,
        tokensUsed: completion.usage?.total_tokens || 0,
      };
    } catch (error) {
      lastError = error;
      if (isModelUnavailableError(error)) {
        const fallback = await resolveAvailableChatModel(client, activeModel);
        if (fallback && fallback !== activeModel) {
          activeModel = fallback;
          continue;
        }
      }
      const status = error?.status || error?.statusCode;
      if ((status === 429 || (status >= 500 && status < 600)) && attempt < 2) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      break;
    }
  }

  throw mapGroqError(lastError, activeModel);
};

export const streamCompletion = async ({
  messages,
  moduleType = 'general',
  model = env.groqModel,
  temperature = 0.4,
  maxTokens = 2048,
  systemOverride = null,
  onToken,
  abortSignal,
}) => {
  const client = getGroqClient();
  const systemMessage = {
    role: 'system',
    content: systemOverride || getSystemPrompt(moduleType),
  };

  let activeModel = resolvedFallbackModel || model || env.groqModel;

  for (let attempt = 0; attempt <= 1; attempt += 1) {
    const effectiveMaxTokens = /gpt-oss/i.test(activeModel)
      ? Math.max(maxTokens, 2048)
      : maxTokens;

    try {
      const stream = await client.chat.completions.create(
        {
          model: activeModel,
          messages: [systemMessage, ...messages],
          temperature,
          max_completion_tokens: effectiveMaxTokens,
          stream: true,
        },
        abortSignal ? { signal: abortSignal } : undefined
      );

      let fullContent = '';
      for await (const chunk of stream) {
        if (abortSignal?.aborted) break;
        const delta = chunk?.choices?.[0]?.delta?.content || '';
        if (delta) {
          fullContent += delta;
          if (onToken) onToken(delta);
        }
      }

      if (!fullContent.trim() && !abortSignal?.aborted) {
        throw new AppError('Nexore AI returned an empty stream response.', 502, 'GROQ_EMPTY_RESPONSE');
      }

      return {
        content: fullContent.trim(),
        model: activeModel,
      };
    } catch (error) {
      if (abortSignal?.aborted || error?.name === 'AbortError') {
        return { content: '', model: activeModel, aborted: true };
      }
      if (attempt === 0 && isModelUnavailableError(error)) {
        const fallback = await resolveAvailableChatModel(client, activeModel);
        if (fallback && fallback !== activeModel) {
          activeModel = fallback;
          continue;
        }
      }
      throw mapGroqError(error, activeModel);
    }
  }
};
