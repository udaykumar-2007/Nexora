import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { generateCompletion, streamCompletion } from '../services/groqService.js';
import { buildPromptContext, saveMessagePair } from '../services/memoryService.js';
import { getUserUsageStats } from '../utils/usageStats.js';

const VALID_MODULES = new Set(['general', 'document', 'language', 'code']);

const findOwnedConversation = async (conversationId, userId) => {
  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND');
  }
  return conversation;
};

export const listConversations = async (req, res, next) => {
  try {
    const { moduleType, search } = req.query;
    const query = { userId: req.user._id };

    if (moduleType && VALID_MODULES.has(moduleType)) {
      query.moduleType = moduleType;
    }

    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.title = { $regex: escaped, $options: 'i' };
    }

    const conversations = await Conversation.find(query)
      .select('title moduleType messageCount summary updatedAt createdAt activeDocumentContext.documents.fileName activeCodeContext.language')
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();

    res.json({
      success: true,
      conversations,
    });
  } catch (error) {
    next(error);
  }
};

export const createConversation = async (req, res, next) => {
  try {
    const { title, moduleType = 'general' } = req.body || {};
    const resolvedModule = VALID_MODULES.has(moduleType) ? moduleType : 'general';

    const conversation = await Conversation.create({
      userId: req.user._id,
      title: title?.trim() || 'New Conversation',
      moduleType: resolvedModule,
    });

    res.status(201).json({
      success: true,
      conversation,
    });
  } catch (error) {
    next(error);
  }
};

export const getConversation = async (req, res, next) => {
  try {
    const conversation = await findOwnedConversation(req.params.id, req.user._id);
    const messages = await Message.find({
      conversationId: conversation._id,
      userId: req.user._id,
    })
      .sort({ createdAt: 1 })
      .lean();

    // Send safe document summaries alongside conversation
    const safeDocs = (conversation.activeDocumentContext?.documents || []).map((d) => ({
      _id: d._id,
      fileName: d.fileName,
      fileSize: d.fileSize,
      fileType: d.fileType,
      wordCount: d.wordCount,
      uploadedAt: d.uploadedAt,
      preview: (d.extractedText || '').slice(0, 320),
    }));

    res.json({
      success: true,
      conversation: {
        ...conversation.toObject(),
        activeDocumentContext: { documents: safeDocs },
      },
      messages,
    });
  } catch (error) {
    next(error);
  }
};

export const renameConversation = async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').trim();
    if (!title) {
      return next(new AppError('Conversation title cannot be empty.', 400, 'VALIDATION_ERROR'));
    }

    const conversation = await findOwnedConversation(req.params.id, req.user._id);
    conversation.title = title.slice(0, 140);
    await conversation.save();

    res.json({
      success: true,
      conversation,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteConversation = async (req, res, next) => {
  try {
    const conversation = await findOwnedConversation(req.params.id, req.user._id);
    await Promise.all([
      Message.deleteMany({ conversationId: conversation._id, userId: req.user._id }),
      Conversation.deleteOne({ _id: conversation._id, userId: req.user._id }),
    ]);

    const usage = await getUserUsageStats(req.user._id);

    res.json({
      success: true,
      message: 'Conversation deleted successfully.',
      usage,
    });
  } catch (error) {
    next(error);
  }
};

export const clearConversationMessages = async (req, res, next) => {
  try {
    const conversation = await findOwnedConversation(req.params.id, req.user._id);
    await Message.deleteMany({ conversationId: conversation._id, userId: req.user._id });

    conversation.summary = '';
    conversation.summaryMessageCount = 0;
    conversation.messageCount = 0;
    await conversation.save();

    const usage = await getUserUsageStats(req.user._id);

    res.json({
      success: true,
      message: 'Chat history cleared for this conversation.',
      conversation,
      usage,
    });
  } catch (error) {
    next(error);
  }
};

export const clearAllHistory = async (req, res, next) => {
  try {
    await Promise.all([
      Message.deleteMany({ userId: req.user._id }),
      Conversation.deleteMany({ userId: req.user._id }),
    ]);

    const usage = await getUserUsageStats(req.user._id);

    res.json({
      success: true,
      message: 'All conversation history has been cleared.',
      usage,
    });
  } catch (error) {
    next(error);
  }
};

export const sendChatMessage = async (req, res, next) => {
  try {
    const { conversationId, message, moduleType = 'general' } = req.body || {};
    const prompt = String(message || '').trim();

    if (!prompt) {
      return next(new AppError('Message content cannot be empty.', 400, 'VALIDATION_ERROR'));
    }

    let conversation;
    if (conversationId) {
      conversation = await findOwnedConversation(conversationId, req.user._id);
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: VALID_MODULES.has(moduleType) ? moduleType : 'general',
      });
    }

    const contextMessages = await buildPromptContext({
      conversation,
      userPrompt: prompt,
    });

    const aiResult = await generateCompletion({
      messages: contextMessages,
      moduleType: conversation.moduleType,
    });

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: prompt,
      assistantContent: aiResult.content,
      assistantMetadata: {
        model: aiResult.model,
        tokensUsed: aiResult.tokensUsed,
        action: 'chat',
      },
    });

    const usage = await getUserUsageStats(req.user._id);

    res.json({
      success: true,
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      userMessage,
      assistantMessage,
      usage,
    });
  } catch (error) {
    next(error);
  }
};

export const streamChatMessage = async (req, res, next) => {
  const abortController = new AbortController();

  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const { conversationId, message, moduleType = 'general' } = req.body || {};
    const prompt = String(message || '').trim();

    if (!prompt) {
      return next(new AppError('Message content cannot be empty.', 400, 'VALIDATION_ERROR'));
    }

    let conversation;
    if (conversationId) {
      conversation = await findOwnedConversation(conversationId, req.user._id);
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: VALID_MODULES.has(moduleType) ? moduleType : 'general',
      });
    }

    const contextMessages = await buildPromptContext({
      conversation,
      userPrompt: prompt,
    });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event, data) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    sendEvent('meta', { conversationId: conversation._id });

    const aiResult = await streamCompletion({
      messages: contextMessages,
      moduleType: conversation.moduleType,
      abortSignal: abortController.signal,
      onToken: (token) => {
        sendEvent('token', { token });
      },
    });

    if (aiResult.aborted && !aiResult.content) {
      sendEvent('aborted', { message: 'Generation stopped.' });
      res.end();
      return;
    }

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: prompt,
      assistantContent: aiResult.content || '[Generation stopped by user]',
      assistantMetadata: {
        model: aiResult.model,
        action: 'chat_stream',
      },
    });

    const usage = await getUserUsageStats(req.user._id);

    sendEvent('done', {
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      userMessage,
      assistantMessage,
      usage,
    });
    res.end();
  } catch (error) {
    if (res.headersSent) {
      res.write(
        `event: error\ndata: ${JSON.stringify({ message: error.message || 'Streaming error', code: error.code || 'STREAM_ERROR' })}\n\n`
      );
      res.end();
    } else {
      next(error);
    }
  }
};

export const regenerateMessage = async (req, res, next) => {
  try {
    const conversation = await findOwnedConversation(req.params.id, req.user._id);
    const messages = await Message.find({
      conversationId: conversation._id,
      userId: req.user._id,
    }).sort({ createdAt: 1 });

    if (messages.length === 0) {
      return next(new AppError('No messages found in this conversation.', 400, 'EMPTY_CONVERSATION'));
    }

    const lastMsg = messages[messages.length - 1];
    let targetUserMsg = lastMsg;

    if (lastMsg.role === 'assistant') {
      await Message.deleteOne({ _id: lastMsg._id });
      conversation.messageCount = Math.max(0, (conversation.messageCount || 1) - 1);
      await conversation.save();
      targetUserMsg = messages[messages.length - 2];
    }

    if (!targetUserMsg || targetUserMsg.role !== 'user') {
      return next(new AppError('No user prompt available to regenerate from.', 400, 'REGENERATE_ERROR'));
    }

    // Temporarily delete or exclude targetUserMsg so buildPromptContext puts it at the end cleanly
    await Message.deleteOne({ _id: targetUserMsg._id });
    conversation.messageCount = Math.max(0, (conversation.messageCount || 1) - 1);
    await conversation.save();

    const contextMessages = await buildPromptContext({
      conversation,
      userPrompt: targetUserMsg.content,
    });

    const aiResult = await generateCompletion({
      messages: contextMessages,
      moduleType: conversation.moduleType,
    });

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: targetUserMsg.content,
      assistantContent: aiResult.content,
      attachments: targetUserMsg.attachments || [],
      userMetadata: targetUserMsg.metadata || {},
      assistantMetadata: {
        model: aiResult.model,
        tokensUsed: aiResult.tokensUsed,
        action: 'regenerate',
      },
    });

    res.json({
      success: true,
      userMessage,
      assistantMessage,
    });
  } catch (error) {
    next(error);
  }
};
