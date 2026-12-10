import { Message } from '../models/Message.js';
import { Conversation } from '../models/Conversation.js';
import { generateCompletion } from './groqService.js';
import { env } from '../config/env.js';

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'and', 'or', 'for', 'to', 'of', 'in', 'a', 'an', 'it',
  'this', 'that', 'with', 'as', 'by', 'from', 'be', 'are', 'was', 'were', 'can', 'could',
  'would', 'should', 'how', 'what', 'why', 'when', 'where', 'who', 'do', 'does', 'did',
  'please', 'explain', 'help', 'me', 'my', 'your', 'you', 'we', 'they', 'them', 'have', 'has',
]);

export const extractKeywords = (text = '', limit = 16) => {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9_\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const counts = new Map();
  for (const word of words) {
    counts.set(word, (counts.get(word) || 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
};

const scoreRelevance = (queryKeywords, msgKeywords = [], msgContent = '') => {
  if (!queryKeywords.length) return 0;
  const targetSet = new Set(msgKeywords);
  const lowerContent = msgContent.toLowerCase();
  let score = 0;

  for (const kw of queryKeywords) {
    if (targetSet.has(kw)) {
      score += 2;
    } else if (lowerContent.includes(kw)) {
      score += 1;
    }
  }
  return score;
};

const truncateText = (text = '', maxChars = 2200) => {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n... [truncated for context efficiency]`;
};

/**
 * Updates the rolling conversation summary asynchronously when enough new messages accumulate.
 */
export const updateRollingSummaryIfNeeded = async (conversationId) => {
  if (!env.groqApiKey) return;

  try {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) return;

    const totalMessages = await Message.countDocuments({ conversationId });
    const unsummarizedCount = totalMessages - (conversation.summaryMessageCount || 0);

    // Summarize once at least 8 messages have accumulated beyond the last summary
    if (unsummarizedCount < 8) return;

    // Leave the latest 4 messages out of the rolling summary so they stay verbatim in recent window
    const messagesToSummarizeCount = Math.max(0, totalMessages - 4);
    if (messagesToSummarizeCount <= (conversation.summaryMessageCount || 0)) return;

    const olderMessages = await Message.find({ conversationId })
      .sort({ createdAt: 1 })
      .skip(conversation.summaryMessageCount || 0)
      .limit(messagesToSummarizeCount - (conversation.summaryMessageCount || 0))
      .lean();

    if (!olderMessages.length) return;

    const transcript = olderMessages
      .map((m) => `${m.role.toUpperCase()}: ${truncateText(m.content, 700)}`)
      .join('\n\n');

    const promptContent = [
      conversation.summary ? `Existing Summary:\n${conversation.summary}\n` : '',
      `New Messages to Incorporate:\n${transcript}`,
      '\nUpdate the rolling summary concisely (max 220 words), preserving key facts, entities, code decisions, language preferences, and unresolved questions.',
    ]
      .filter(Boolean)
      .join('\n');

    const result = await generateCompletion({
      messages: [{ role: 'user', content: promptContent }],
      temperature: 0.2,
      maxTokens: 350,
      systemOverride:
        'You maintain concise, factual conversation memory summaries for an AI workspace. Preserve concrete details, file names, code concepts, and user goals.',
    });

    conversation.summary = result.content;
    conversation.summaryMessageCount = messagesToSummarizeCount;
    await conversation.save();
  } catch (err) {
    // Non-fatal: summary update should never disrupt the user's primary response
    console.warn('[MemoryService] Rolling summary update skipped:', err.message);
  }
};

/**
 * Selects relevant snippets from active documents based on the user's query.
 */
const selectRelevantDocumentContext = (documents = [], userQuery = '', maxTotalChars = 14000) => {
  if (!documents.length) return '';

  const queryKeywords = extractKeywords(userQuery, 12);
  const parts = [];
  let remainingBudget = maxTotalChars;

  for (const doc of documents) {
    if (remainingBudget <= 400) break;
    const text = doc.extractedText || '';
    const header = `--- DOCUMENT: ${doc.fileName} (${doc.wordCount} words) ---\n`;

    if (text.length <= remainingBudget - header.length) {
      parts.push(`${header}${text}`);
      remainingBudget -= header.length + text.length;
      continue;
    }

    // Split large document into ~2500-char segments and pick the most relevant segments + opening
    const segmentSize = 2500;
    const segments = [];
    for (let i = 0; i < text.length; i += segmentSize) {
      segments.push({
        index: i,
        text: text.slice(i, i + segmentSize),
      });
    }

    const scored = segments.map((seg, idx) => ({
      ...seg,
      score: (idx === 0 ? 2 : 0) + scoreRelevance(queryKeywords, [], seg.text),
    }));

    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    const chosen = [];
    let docBudget = Math.min(remainingBudget - header.length, 9000);

    for (const seg of scored) {
      if (docBudget <= 300) break;
      chosen.push(seg);
      docBudget -= seg.text.length;
    }

    chosen.sort((a, b) => a.index - b.index);
    const excerpt = chosen.map((s) => s.text).join('\n[...]\n');
    parts.push(`${header}${excerpt}`);
    remainingBudget -= header.length + excerpt.length;
  }

  return parts.join('\n\n');
};

/**
 * Builds a token-conscious context array of messages for Groq using:
 * 1) Rolling summary
 * 2) Relevant earlier messages (keyword matched)
 * 3) Recent messages verbatim
 * 4) Active module context (document text, code/optimized code, language context)
 * 5) Current user prompt
 */
export const buildPromptContext = async ({
  conversation,
  userPrompt,
  maxRecent = 6,
  maxRelevant = 3,
  includeDocumentContext = true,
}) => {
  const allMessages = await Message.find({
    conversationId: conversation._id,
    userId: conversation.userId,
  })
    .sort({ createdAt: 1 })
    .select('role content keywords metadata.action createdAt')
    .lean();

  const recentSliceStart = Math.max(0, allMessages.length - maxRecent);
  const recentMessages = allMessages.slice(recentSliceStart);
  const olderMessages = allMessages.slice(0, recentSliceStart);

  // Find relevant historical messages outside the recent window
  const queryKeywords = extractKeywords(userPrompt, 12);
  const relevantOlder = olderMessages
    .map((msg, idx) => ({
      msg,
      idx,
      score: scoreRelevance(queryKeywords, msg.keywords, msg.content),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxRelevant)
    .sort((a, b) => a.idx - b.idx)
    .map((item) => item.msg);

  const contextMessages = [];

  // System-level context block delivered as an initial user/system priming note
  const contextBlocks = [];

  if (conversation.summary) {
    contextBlocks.push(`[Conversation Memory Summary]\n${conversation.summary}`);
  }

  if (relevantOlder.length > 0) {
    const snippets = relevantOlder
      .map((m) => `- ${m.role.toUpperCase()}: ${truncateText(m.content, 600)}`)
      .join('\n');
    contextBlocks.push(`[Relevant Earlier Messages]\n${snippets}`);
  }

  if (
    includeDocumentContext &&
    conversation.moduleType === 'document' &&
    conversation.activeDocumentContext?.documents?.length > 0
  ) {
    const docText = selectRelevantDocumentContext(
      conversation.activeDocumentContext.documents,
      userPrompt
    );
    if (docText) {
      contextBlocks.push(`[Active Uploaded Document Content]\n${docText}`);
    }
  }

  if (conversation.moduleType === 'code' && conversation.activeCodeContext?.code) {
    const { language, fileName, code, lastOptimizedCode } = conversation.activeCodeContext;
    let codeBlock = `[Active Code Context (${language}${fileName ? ` - ${fileName}` : ''})]\n\`\`\`${language}\n${truncateText(code, 7500)}\n\`\`\``;
    if (lastOptimizedCode) {
      codeBlock += `\n\n[Most Recent Optimized Version]\n\`\`\`${language}\n${truncateText(lastOptimizedCode, 6000)}\n\`\`\``;
    }
    contextBlocks.push(codeBlock);
  }

  if (contextBlocks.length > 0) {
    contextMessages.push({
      role: 'user',
      content: `Use the following verified workspace context when answering:\n\n${contextBlocks.join('\n\n')}`,
    });
    contextMessages.push({
      role: 'assistant',
      content: 'Understood. I will use the provided workspace context and conversation history accurately.',
    });
  }

  for (const msg of recentMessages) {
    contextMessages.push({
      role: msg.role,
      content: truncateText(msg.content, 3000),
    });
  }

  contextMessages.push({
    role: 'user',
    content: userPrompt,
  });

  return contextMessages;
};

export const saveMessagePair = async ({
  conversation,
  userId,
  userContent,
  assistantContent,
  attachments = [],
  userMetadata = {},
  assistantMetadata = {},
}) => {
  const userMessage = await Message.create({
    conversationId: conversation._id,
    userId,
    role: 'user',
    content: userContent,
    attachments,
    keywords: extractKeywords(userContent),
    metadata: userMetadata,
  });

  const assistantMessage = await Message.create({
    conversationId: conversation._id,
    userId,
    role: 'assistant',
    content: assistantContent,
    keywords: extractKeywords(assistantContent),
    metadata: assistantMetadata,
  });

  const isFirstExchange = (conversation.messageCount || 0) === 0;
  if (isFirstExchange && conversation.title === 'New Conversation') {
    const cleanTitle = userContent
      .replace(/[#*`\n]+/g, ' ')
      .trim()
      .slice(0, 60);
    if (cleanTitle) {
      conversation.title = cleanTitle + (userContent.trim().length > 60 ? '...' : '');
    }
  }

  conversation.messageCount = (conversation.messageCount || 0) + 2;
  await conversation.save();

  // Fire-and-forget rolling summary check
  updateRollingSummaryIfNeeded(conversation._id);

  return { userMessage, assistantMessage };
};
