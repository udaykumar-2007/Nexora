import { Conversation } from '../models/Conversation.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { extractTextFromDocument, safeUnlink } from '../utils/fileParser.js';
import { generateCompletion } from '../services/groqService.js';
import { buildPromptContext, saveMessagePair } from '../services/memoryService.js';
import { transcribeAudioFile } from '../services/assemblyAIService.js';
import { fetchMurfVoices, synthesizeWithMurf } from '../services/murfService.js';

const buildLanguagePrompt = ({ mode, text, sourceLang, targetLang }) => {
  const srcLabel = !sourceLang || sourceLang === 'auto' ? 'the automatically detected language' : sourceLang;

  switch (mode) {
    case 'translate':
      return `Translate the following text from ${srcLabel} into ${targetLang}. Preserve exact meaning, tone, and formatting. Provide only the translated text (and if source was auto-detected, add a brief final line noting "Detected language: <language>").\n\nText:\n${text}`;
    case 'simplify':
      return `Explain the following content in Simple English:\n- Replace difficult vocabulary with common everyday words.\n- Use short, clear sentences.\n- Preserve the original meaning.\n- Avoid unnecessary technical terminology.\n- Briefly explain any technical words that must remain.\n\nContent:\n${text}`;
    case 'summarize_simple':
      return `Summarize the following content in Simple English using short sentences and easy words, preserving all key points:\n\nContent:\n${text}`;
    case 'formal_to_casual':
      return `Convert the following formal English text into natural, warm, conversational English while keeping the exact meaning:\n\nText:\n${text}`;
    case 'casual_to_formal':
      return `Convert the following conversational English text into polished, professional business English while preserving the original meaning:\n\nText:\n${text}`;
    case 'grammar':
      return `Correct all grammar, spelling, punctuation, and phrasing issues in the text below. Provide:\n1. **Corrected Text**\n2. **Key Corrections Made** (concise bullet list)\n\nText:\n${text}`;
    case 'rewrite':
      return `Rewrite the following text clearly and smoothly while strictly preserving its original meaning. Provide the rewritten version first, followed by 2 alternative phrasing variations:\n\nText:\n${text}`;
    case 'explain_words':
      return `Identify the difficult, uncommon, or technical words/phrases in the text below and explain each one in simple, everyday English with an example sentence:\n\nText:\n${text}`;
    case 'chat':
    default:
      return targetLang && targetLang !== 'auto'
        ? `Respond in ${targetLang} (or explain clearly in ${targetLang} / Simple English as appropriate) to the following message:\n\n${text}`
        : text;
  }
};

export const processLanguage = async (req, res, next) => {
  const uploadedFile = req.file;

  try {
    const {
      conversationId,
      text = '',
      mode = 'translate',
      sourceLang = 'auto',
      targetLang = 'Spanish',
      generateAudio = false,
      voiceId = 'en-US-natalie',
    } = req.body || {};

    let inputContent = String(text || '').trim();
    const attachments = [];

    if (uploadedFile) {
      const parsed = await extractTextFromDocument(uploadedFile.path, uploadedFile.originalname);
      inputContent = inputContent ? `${inputContent}\n\n${parsed.text}` : parsed.text;
      attachments.push({
        fileName: uploadedFile.originalname,
        fileSize: uploadedFile.size,
        mimeType: parsed.extension,
        kind: 'document',
      });
    }

    if (!inputContent) {
      return next(
        new AppError('Please enter text or upload a document (PDF, DOCX, TXT) to process.', 400, 'VALIDATION_ERROR')
      );
    }

    // Cap single-pass document translation/simplification cleanly
    const processedInput = inputContent.slice(0, 14000);

    let conversation;
    if (conversationId) {
      conversation = await Conversation.findOne({ _id: conversationId, userId: req.user._id });
      if (!conversation) {
        return next(new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND'));
      }
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: 'language',
        languageContext: { sourceLang, targetLang },
      });
    }

    conversation.languageContext = { sourceLang, targetLang };
    await conversation.save();

    const promptForModel = buildLanguagePrompt({
      mode,
      text: processedInput,
      sourceLang,
      targetLang,
    });

    const contextMessages = await buildPromptContext({
      conversation,
      userPrompt: promptForModel,
      maxRecent: 6,
      maxRelevant: 2,
    });

    const aiResult = await generateCompletion({
      messages: contextMessages,
      moduleType: 'language',
      temperature: mode === 'translate' || mode === 'grammar' ? 0.2 : 0.45,
      maxTokens: 2200,
    });

    let audioResult = null;
    let audioWarning = null;
    if (generateAudio === true || generateAudio === 'true') {
      try {
        audioResult = await synthesizeWithMurf({
          text: aiResult.content,
          voiceId,
        });
      } catch (audioErr) {
        audioWarning = audioErr.message;
      }
    }

    const userDisplayText = uploadedFile
      ? `[${mode.toUpperCase()} • ${uploadedFile.originalname}] ${text || 'Process uploaded document'}`
      : `[${mode.toUpperCase()}${mode === 'translate' ? ` → ${targetLang}` : ''}] ${processedInput.slice(0, 600)}${processedInput.length > 600 ? '...' : ''}`;

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: userDisplayText,
      assistantContent: aiResult.content,
      attachments,
      userMetadata: { sourceLang, targetLang, action: mode },
      assistantMetadata: {
        model: aiResult.model,
        tokensUsed: aiResult.tokensUsed,
        action: mode,
        sourceLang,
        targetLang,
        audioDataUrl: audioResult?.audioDataUrl || '',
      },
    });

    res.json({
      success: true,
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      resultText: aiResult.content,
      audio: audioResult,
      audioWarning,
      userMessage,
      assistantMessage,
    });
  } catch (error) {
    next(error);
  } finally {
    if (uploadedFile) await safeUnlink(uploadedFile.path);
  }
};

export const transcribeAudio = async (req, res, next) => {
  const uploadedAudio = req.file;
  try {
    if (!uploadedAudio) {
      return next(new AppError('Please record or upload an audio file.', 400, 'NO_AUDIO_FILE'));
    }

    const languageCode = req.body?.languageCode || 'auto';
    const transcription = await transcribeAudioFile(uploadedAudio.path, { languageCode });

    res.json({
      success: true,
      ...transcription,
    });
  } catch (error) {
    next(error);
  } finally {
    if (uploadedAudio) await safeUnlink(uploadedAudio.path);
  }
};

export const getVoices = async (_req, res, next) => {
  try {
    const voices = await fetchMurfVoices();
    res.json({
      success: true,
      voices,
    });
  } catch (error) {
    next(error);
  }
};

export const textToSpeech = async (req, res, next) => {
  try {
    const { text, voiceId = 'en-US-natalie', format = 'MP3', pitch = 0, rate = 0 } = req.body || {};
    const audio = await synthesizeWithMurf({ text, voiceId, format, pitch, rate });

    res.json({
      success: true,
      ...audio,
    });
  } catch (error) {
    next(error);
  }
};

export const speechToSpeechPipeline = async (req, res, next) => {
  const uploadedAudio = req.file;

  try {
    if (!uploadedAudio) {
      return next(new AppError('Please record or upload an audio file for the speech-to-speech workflow.', 400, 'NO_AUDIO_FILE'));
    }

    const {
      conversationId,
      mode = 'translate',
      sourceLang = 'auto',
      targetLang = 'Spanish',
      voiceId = 'en-US-natalie',
    } = req.body || {};

    // Step 1: AssemblyAI Speech-to-Text
    const transcription = await transcribeAudioFile(uploadedAudio.path, {
      languageCode: sourceLang === 'auto' ? 'auto' : undefined,
    });

    // Step 2: Groq AI Text Processing (Translate / Simplify / Rewrite / Converse)
    let conversation;
    if (conversationId) {
      conversation = await Conversation.findOne({ _id: conversationId, userId: req.user._id });
      if (!conversation) {
        return next(new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND'));
      }
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: 'language',
        languageContext: { sourceLang: transcription.detectedLanguage || sourceLang, targetLang },
      });
    }

    const promptForModel = buildLanguagePrompt({
      mode,
      text: transcription.text,
      sourceLang: transcription.detectedLanguage || sourceLang,
      targetLang,
    });

    const contextMessages = await buildPromptContext({
      conversation,
      userPrompt: promptForModel,
      maxRecent: 4,
    });

    const aiResult = await generateCompletion({
      messages: contextMessages,
      moduleType: 'language',
      temperature: 0.3,
      maxTokens: 1500,
      systemOverride:
        'You are Nexora AI Language specialist inside a voice pipeline. Return clean, natural spoken text only—no markdown symbols, asterisks, or meta commentary unless translating.',
    });

    // Clean any residual markdown or "Detected language:" trailer before TTS
    const cleanSpokenText = aiResult.content
      .replace(/Detected language:.*$/im, '')
      .replace(/[*_`#]/g, '')
      .trim();

    // Step 3: Murf AI Text-to-Speech
    const audio = await synthesizeWithMurf({
      text: cleanSpokenText || aiResult.content,
      voiceId,
      format: 'MP3',
    });

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: `[Voice Input • ${transcription.detectedLanguage || 'auto'}] ${transcription.text}`,
      assistantContent: cleanSpokenText || aiResult.content,
      attachments: [
        {
          fileName: uploadedAudio.originalname || 'voice-recording.webm',
          fileSize: uploadedAudio.size,
          mimeType: uploadedAudio.mimetype,
          kind: 'audio',
        },
      ],
      userMetadata: {
        transcription: transcription.text,
        sourceLang: transcription.detectedLanguage,
        targetLang,
        action: 'speech_to_speech',
      },
      assistantMetadata: {
        model: aiResult.model,
        action: 'speech_to_speech',
        targetLang,
        audioDataUrl: audio.audioDataUrl,
      },
    });

    res.json({
      success: true,
      pipeline: 'Nexore (STT) -> Nexore (Processing) -> Nexore (TTS)',
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      originalTranscription: transcription.text,
      detectedLanguage: transcription.detectedLanguage,
      processedText: cleanSpokenText || aiResult.content,
      targetLang,
      audio,
      userMessage,
      assistantMessage,
    });
  } catch (error) {
    next(error);
  } finally {
    if (uploadedAudio) await safeUnlink(uploadedAudio.path);
  }
};
