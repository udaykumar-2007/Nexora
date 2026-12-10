import { Conversation } from '../models/Conversation.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { extractTextFromDocument, safeUnlink } from '../utils/fileParser.js';
import { analyzeDocuments, getSupportedDocumentActions } from '../services/documentService.js';
import { generateCompletion } from '../services/groqService.js';
import { buildPromptContext, saveMessagePair } from '../services/memoryService.js';

const ACTION_LABELS = {
  summarize: 'Summarize document',
  analyze: 'Detailed document analysis',
  key_points: 'Extract important points',
  keywords: 'Extract keywords',
  simplify: 'Explain difficult paragraphs in Simple English',
  qa: 'Generate questions and answers',
  entities: 'Extract dates, names, and entities',
  topic: 'Identify main topic',
  outline: 'Generate structured outline',
  compare: 'Compare two documents',
};

const toSafeDocumentList = (documents = []) =>
  documents.map((d) => ({
    _id: d._id,
    fileName: d.fileName,
    fileSize: d.fileSize,
    fileType: d.fileType,
    wordCount: d.wordCount,
    uploadedAt: d.uploadedAt,
    preview: (d.extractedText || '').slice(0, 320),
  }));

export const uploadAndAnalyzeDocuments = async (req, res, next) => {
  const uploadedFiles = req.files || [];

  try {
    const {
      conversationId,
      pastedText = '',
      pastedTitle = 'Pasted Document',
      action = 'summarize',
      customQuestion = '',
      replaceExisting = 'false',
    } = req.body || {};

    if (uploadedFiles.length === 0 && !String(pastedText).trim()) {
      return next(
        new AppError('Please upload at least one PDF, DOCX, or TXT file, or paste text content.', 400, 'NO_INPUT')
      );
    }

    let conversation;
    if (conversationId) {
      conversation = await Conversation.findOne({ _id: conversationId, userId: req.user._id });
      if (!conversation) {
        return next(new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND'));
      }
    } else {
      const initialTitle = uploadedFiles[0]?.originalname || pastedTitle || 'Document Analysis';
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: 'document',
        title: String(initialTitle).slice(0, 100),
      });
    }

    const newDocs = [];
    for (const file of uploadedFiles) {
      const parsed = await extractTextFromDocument(file.path, file.originalname);
      newDocs.push({
        fileName: file.originalname,
        fileSize: file.size,
        fileType: parsed.extension,
        extractedText: parsed.text.slice(0, 120000),
        wordCount: parsed.wordCount,
        uploadedAt: new Date(),
      });
    }

    if (String(pastedText).trim()) {
      const cleanPaste = String(pastedText).trim();
      newDocs.push({
        fileName: `${String(pastedTitle || 'Pasted Text').trim()}.txt`,
        fileSize: Buffer.byteLength(cleanPaste, 'utf-8'),
        fileType: '.txt',
        extractedText: cleanPaste.slice(0, 120000),
        wordCount: cleanPaste.split(/\s+/).filter(Boolean).length,
        uploadedAt: new Date(),
      });
    }

    const existingDocs = replaceExisting === 'true' ? [] : conversation.activeDocumentContext?.documents || [];
    const mergedDocs = [...existingDocs, ...newDocs].slice(-5);

    conversation.activeDocumentContext = { documents: mergedDocs };
    await conversation.save();

    if (action === 'upload_only') {
      return res.json({
        success: true,
        message: `${newDocs.length} document${newDocs.length > 1 ? 's' : ''} uploaded and indexed for analysis.`,
        conversationId: conversation._id,
        conversationTitle: conversation.title,
        documents: toSafeDocumentList(conversation.activeDocumentContext.documents),
      });
    }

    const aiResult = await analyzeDocuments({
      documents: conversation.activeDocumentContext.documents,
      action,
      customQuestion,
    });

    const userPromptLabel =
      customQuestion.trim() ||
      `${ACTION_LABELS[action] || 'Analyze document'} (${newDocs.map((d) => d.fileName).join(', ')})`;

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: userPromptLabel,
      assistantContent: aiResult.content,
      attachments: newDocs.map((d) => ({
        fileName: d.fileName,
        fileSize: d.fileSize,
        mimeType: d.fileType,
        kind: 'document',
      })),
      assistantMetadata: {
        model: aiResult.model,
        tokensUsed: aiResult.tokensUsed,
        action,
      },
    });

    res.json({
      success: true,
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      documents: toSafeDocumentList(conversation.activeDocumentContext.documents),
      userMessage,
      assistantMessage,
      chunked: Boolean(aiResult.chunked),
    });
  } catch (error) {
    next(error);
  } finally {
    await Promise.all(uploadedFiles.map((f) => safeUnlink(f.path)));
  }
};

export const runDocumentAction = async (req, res, next) => {
  try {
    const { conversationId, action = 'chat', prompt = '', pastedText = '' } = req.body || {};

    let conversation;
    if (conversationId) {
      conversation = await Conversation.findOne({ _id: conversationId, userId: req.user._id });
      if (!conversation) {
        return next(new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND'));
      }
    } else if (String(pastedText).trim()) {
      const cleanPaste = String(pastedText).trim();
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: 'document',
        title: 'Document Analysis',
        activeDocumentContext: {
          documents: [
            {
              fileName: 'Pasted Text.txt',
              fileSize: Buffer.byteLength(cleanPaste, 'utf-8'),
              fileType: '.txt',
              extractedText: cleanPaste.slice(0, 120000),
              wordCount: cleanPaste.split(/\s+/).filter(Boolean).length,
            },
          ],
        },
      });
    } else {
      return next(new AppError('Please upload or paste a document first.', 400, 'NO_DOCUMENT'));
    }

    const docs = conversation.activeDocumentContext?.documents || [];
    if (docs.length === 0) {
      return next(
        new AppError('No active documents in this conversation. Please upload a PDF, DOCX, or TXT file.', 400, 'NO_DOCUMENT')
      );
    }

    let aiResult;
    let userContent;

    if (action === 'chat') {
      const question = String(prompt).trim();
      if (!question) {
        return next(new AppError('Please enter a question about your document.', 400, 'VALIDATION_ERROR'));
      }
      userContent = question;

      const contextMessages = await buildPromptContext({
        conversation,
        userPrompt: question,
        includeDocumentContext: true,
      });

      aiResult = await generateCompletion({
        messages: contextMessages,
        moduleType: 'document',
        temperature: 0.3,
        maxTokens: 2048,
      });
    } else {
      const supported = getSupportedDocumentActions();
      if (!supported.includes(action)) {
        return next(new AppError(`Unsupported document action "${action}".`, 400, 'INVALID_ACTION'));
      }
      if (action === 'compare' && docs.length < 2) {
        return next(
          new AppError('Please upload or paste at least two documents to compare differences.', 400, 'COMPARE_NEEDS_TWO')
        );
      }

      userContent = prompt.trim() || ACTION_LABELS[action] || action;
      aiResult = await analyzeDocuments({
        documents: docs,
        action,
        customQuestion: prompt,
      });
    }

    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent,
      assistantContent: aiResult.content,
      assistantMetadata: {
        model: aiResult.model,
        tokensUsed: aiResult.tokensUsed,
        action,
      },
    });

    res.json({
      success: true,
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      documents: toSafeDocumentList(docs),
      userMessage,
      assistantMessage,
    });
  } catch (error) {
    next(error);
  }
};

export const removeDocumentFromConversation = async (req, res, next) => {
  try {
    const { conversationId, docId } = req.params;
    const conversation = await Conversation.findOne({ _id: conversationId, userId: req.user._id });
    if (!conversation) {
      return next(new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND'));
    }

    const existing = conversation.activeDocumentContext?.documents || [];
    conversation.activeDocumentContext.documents = existing.filter((d) => String(d._id) !== String(docId));
    await conversation.save();

    res.json({
      success: true,
      message: 'Document removed from workspace context.',
      documents: toSafeDocumentList(conversation.activeDocumentContext.documents),
    });
  } catch (error) {
    next(error);
  }
};
