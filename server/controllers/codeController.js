import { Conversation } from '../models/Conversation.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { extractTextFromCodeFile, safeUnlink } from '../utils/fileParser.js';
import { generateCompletion } from '../services/groqService.js';
import { buildPromptContext, saveMessagePair } from '../services/memoryService.js';

export const uploadCodeFile = async (req, res, next) => {
  const uploadedFile = req.file;
  try {
    if (!uploadedFile) {
      return next(new AppError('Please select a code or text file to upload.', 400, 'NO_FILE'));
    }

    const parsed = await extractTextFromCodeFile(uploadedFile.path, uploadedFile.originalname);

    res.json({
      success: true,
      fileName: uploadedFile.originalname,
      fileSize: uploadedFile.size,
      language: parsed.language,
      code: parsed.code,
    });
  } catch (error) {
    next(error);
  } finally {
    if (uploadedFile) await safeUnlink(uploadedFile.path);
  }
};

const ACTION_PROMPTS = {
  full_review: 'Perform a comprehensive, senior-level code review covering syntax errors, logical bugs, runtime errors, inefficiencies, security vulnerabilities, code duplication, naming improvements, clean coding practices, time/space complexity, edge cases, test cases, and provide an optimized version.',
  bugs: 'Focus deeply on detecting syntax errors, logical bugs, potential runtime crashes, and edge-case failures, and show exact fixes.',
  optimize: 'Refactor and optimize this code for performance, readability, clean coding practices, and better variable/function naming. Provide the full optimized code and explain the time/space complexity improvements.',
  explain_line_by_line: 'Explain this code line by line (or logical block by block) clearly so a developer can trace every step of execution.',
  explain_simple: 'Explain the complete program in Simple English with short sentences, everyday analogies, and no unnecessary jargon.',
  security: 'Audit this code for security vulnerabilities (injection, XSS, auth flaws, unsafe input handling, resource leaks, secrets exposure) and provide hardened code.',
  test_cases: 'Identify all edge cases and generate comprehensive unit test cases covering normal paths, boundary inputs, and error conditions.',
};

const parseStructuredReview = (rawText) => {
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

export const reviewCode = async (req, res, next) => {
  try {
    const {
      conversationId,
      code = '',
      language = 'javascript',
      fileName = '',
      action = 'full_review',
      prompt = '',
    } = req.body || {};

    let conversation;
    if (conversationId) {
      conversation = await Conversation.findOne({ _id: conversationId, userId: req.user._id });
      if (!conversation) {
        return next(new AppError('Conversation not found or access denied.', 404, 'CONVERSATION_NOT_FOUND'));
      }
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        moduleType: 'code',
        title: fileName ? `Review: ${fileName}` : `Code Review (${language})`,
      });
    }

    const activeCode = String(code || '').trim() || conversation.activeCodeContext?.code || '';
    if (!activeCode) {
      return next(new AppError('Please paste code into the editor or upload a code file.', 400, 'NO_CODE'));
    }

    conversation.activeCodeContext = {
      language: language || conversation.activeCodeContext?.language || 'javascript',
      fileName: fileName || conversation.activeCodeContext?.fileName || '',
      code: activeCode.slice(0, 60000),
      lastOptimizedCode: conversation.activeCodeContext?.lastOptimizedCode || '',
    };
    await conversation.save();

    // Follow-up conversational question about current or previously optimized code
    if (action === 'chat') {
      const followUp = String(prompt || '').trim();
      if (!followUp) {
        return next(new AppError('Please enter a follow-up question about the code.', 400, 'VALIDATION_ERROR'));
      }

      const contextMessages = await buildPromptContext({
        conversation,
        userPrompt: followUp,
      });

      const aiResult = await generateCompletion({
        messages: contextMessages,
        moduleType: 'code',
        temperature: 0.3,
        maxTokens: 2400,
      });

      const { userMessage, assistantMessage } = await saveMessagePair({
        conversation,
        userId: req.user._id,
        userContent: followUp,
        assistantContent: aiResult.content,
        assistantMetadata: {
          model: aiResult.model,
          tokensUsed: aiResult.tokensUsed,
          action: 'chat',
        },
      });

      return res.json({
        success: true,
        conversationId: conversation._id,
        conversationTitle: conversation.title,
        structuredReview: null,
        userMessage,
        assistantMessage,
      });
    }

    const useStructuredJson = action === 'full_review' || action === 'optimize' || action === 'bugs' || action === 'security';
    const taskDescription = prompt.trim() || ACTION_PROMPTS[action] || ACTION_PROMPTS.full_review;

    if (useStructuredJson) {
      const structuredPrompt = `Analyze the following ${language} code as a senior engineer.
Task: ${taskDescription}

Code${fileName ? ` (${fileName})` : ''}:
\`\`\`${language}
${activeCode.slice(0, 15000)}
\`\`\`

Return a valid JSON object with EXACTLY these keys:
{
  "overallAssessment": "Concise 2-4 sentence summary of code health, correctness, and architecture.",
  "detectedBugs": ["List each syntax error, logical bug, runtime error, or code duplication issue; empty array if none."],
  "errorExplanation": "Detailed explanation of the bugs/issues found (or state 'No critical errors detected' if clean).",
  "whyItOccurs": "Root cause explanation of why the bugs/inefficiencies occur.",
  "suggestedSolution": "Step-by-step recommended solution, clean coding practices, and better variable/function naming suggestions.",
  "optimizedCode": "Complete, runnable, clean optimized ${language} code (raw code string without markdown backticks).",
  "timeComplexity": "Original vs Optimized Time Complexity (e.g., Original: O(n^2) -> Optimized: O(n)) with brief explanation.",
  "spaceComplexity": "Original vs Optimized Space Complexity with brief explanation.",
  "securityRecommendations": ["Specific security findings and hardening tips."],
  "edgeCases": ["Important edge cases to handle."],
  "testCases": ["Concrete test cases (input -> expected output)."]
}`;

      const contextMessages = await buildPromptContext({
        conversation,
        userPrompt: structuredPrompt,
        maxRecent: 4,
        maxRelevant: 2,
      });

      const aiResult = await generateCompletion({
        messages: contextMessages,
        moduleType: 'code',
        temperature: 0.25,
        maxTokens: 2800,
        jsonMode: true,
      });

      const structured = parseStructuredReview(aiResult.content);
      const optimizedCode = structured?.optimizedCode || '';

      if (optimizedCode) {
        conversation.activeCodeContext.lastOptimizedCode = optimizedCode;
        await conversation.save();
      }

      const markdownFallback = structured
        ? [
            `### Overall Code Assessment\n${structured.overallAssessment || ''}`,
            structured.detectedBugs?.length
              ? `### Detected Bugs\n${structured.detectedBugs.map((b) => `- ${b}`).join('\n')}`
              : '### Detected Bugs\nNo critical bugs detected.',
            `### Suggested Solution\n${structured.suggestedSolution || ''}`,
            optimizedCode ? `### Optimized Code\n\`\`\`${language}\n${optimizedCode}\n\`\`\`` : '',
            `### Complexity\n- **Time:** ${structured.timeComplexity || 'N/A'}\n- **Space:** ${structured.spaceComplexity || 'N/A'}`,
          ]
            .filter(Boolean)
            .join('\n\n')
        : aiResult.content;

      const userLabel = `[${action.replace(/_/g, ' ').toUpperCase()} • ${language}${fileName ? ` • ${fileName}` : ''}]`;

      const { userMessage, assistantMessage } = await saveMessagePair({
        conversation,
        userId: req.user._id,
        userContent: userLabel,
        assistantContent: markdownFallback,
        assistantMetadata: {
          model: aiResult.model,
          tokensUsed: aiResult.tokensUsed,
          action,
          structuredData: structured,
        },
      });

      return res.json({
        success: true,
        conversationId: conversation._id,
        conversationTitle: conversation.title,
        structuredReview: structured,
        originalCode: activeCode,
        language,
        userMessage,
        assistantMessage,
      });
    }

    // Markdown-oriented explanations (line-by-line, simple English, test cases)
    const mdPrompt = `${taskDescription}\n\nLanguage: ${language}\n\`\`\`${language}\n${activeCode.slice(0, 15000)}\n\`\`\``;
    const contextMessages = await buildPromptContext({
      conversation,
      userPrompt: mdPrompt,
      maxRecent: 4,
    });

    const aiResult = await generateCompletion({
      messages: contextMessages,
      moduleType: 'code',
      temperature: 0.3,
      maxTokens: 2400,
    });

    const userLabel = `[${action.replace(/_/g, ' ').toUpperCase()} • ${language}]`;
    const { userMessage, assistantMessage } = await saveMessagePair({
      conversation,
      userId: req.user._id,
      userContent: userLabel,
      assistantContent: aiResult.content,
      assistantMetadata: {
        model: aiResult.model,
        tokensUsed: aiResult.tokensUsed,
        action,
      },
    });

    return res.json({
      success: true,
      conversationId: conversation._id,
      conversationTitle: conversation.title,
      structuredReview: null,
      originalCode: activeCode,
      language,
      userMessage,
      assistantMessage,
    });
  } catch (error) {
    next(error);
  }
};
