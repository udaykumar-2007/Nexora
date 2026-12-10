import { generateCompletion } from './groqService.js';
import { chunkText } from '../utils/fileParser.js';

const ACTION_INSTRUCTIONS = {
  summarize:
    'Provide a clear, accurate executive summary of the document, covering its purpose, main arguments, and conclusions.',
  analyze:
    'Provide a detailed, structured analysis covering: 1) Core Thesis & Purpose, 2) Key Arguments & Evidence, 3) Tone & Audience, 4) Strengths & Gaps, 5) Actionable Takeaways.',
  key_points:
    'Extract the most important points and takeaways as a clean, prioritized bulleted list grounded strictly in the document.',
  keywords:
    'Extract the primary keywords, key phrases, and domain concepts from the document, grouped logically with brief relevance notes.',
  simplify:
    'Explain the difficult or dense paragraphs of this document in Simple English. Use everyday words, short sentences, avoid unnecessary jargon, and explain any unavoidable technical terms.',
  qa:
    'Generate 8 to 10 high-value Questions and Answers based strictly on this document to test comprehension and highlight critical facts.',
  entities:
    'Extract all important People/Names, Organizations, Dates/Timelines, Locations, Metrics/Amounts, and Named Entities mentioned in the document in organized Markdown sections.',
  topic:
    'Identify the primary topic, subtopics, document category/domain, and target audience with brief evidence from the text.',
  outline:
    'Generate a clean, hierarchical structured outline (headings, subheadings, and key bullet points) representing the entire document.',
  compare:
    'Compare the two provided documents systematically: 1) High-level Summary of Each, 2) Key Similarities, 3) Key Differences (content, facts, tone, scope), 4) Notable Additions or Omissions.',
};

export const getSupportedDocumentActions = () => Object.keys(ACTION_INSTRUCTIONS);

/**
 * Processes single or multiple documents for a given Document AI action.
 * Uses hierarchical chunk summarization for large documents so context limits are respected.
 */
export const analyzeDocuments = async ({ documents, action = 'summarize', customQuestion = '' }) => {
  if (!documents || documents.length === 0) {
    throw new Error('No document content available to analyze.');
  }

  if (action === 'compare') {
    if (documents.length < 2) {
      throw new Error('Document comparison requires two documents. Please upload or paste a second document.');
    }
    const [docA, docB] = documents;
    const textA = docA.extractedText.slice(0, 12000);
    const textB = docB.extractedText.slice(0, 12000);

    const prompt = `${ACTION_INSTRUCTIONS.compare}

=== DOCUMENT A: ${docA.fileName} ===
${textA}${docA.extractedText.length > 12000 ? '\n[...truncated]' : ''}

=== DOCUMENT B: ${docB.fileName} ===
${textB}${docB.extractedText.length > 12000 ? '\n[...truncated]' : ''}

${customQuestion ? `Additional user focus: ${customQuestion}` : ''}`;

    return generateCompletion({
      messages: [{ role: 'user', content: prompt }],
      moduleType: 'document',
      temperature: 0.3,
      maxTokens: 2200,
    });
  }

  const combinedText = documents
    .map((d) => `=== FILE: ${d.fileName} ===\n${d.extractedText}`)
    .join('\n\n');

  const instruction = customQuestion
    ? `${ACTION_INSTRUCTIONS[action] || 'Answer the user request based strictly on the document.'}\n\nUser Request: ${customQuestion}`
    : ACTION_INSTRUCTIONS[action] || ACTION_INSTRUCTIONS.analyze;

  // Direct analysis for standard documents under 13,000 characters
  if (combinedText.length <= 13000) {
    const prompt = `${instruction}\n\nDocument Content:\n${combinedText}`;
    return generateCompletion({
      messages: [{ role: 'user', content: prompt }],
      moduleType: 'document',
      temperature: 0.3,
      maxTokens: 2200,
    });
  }

  // Hierarchical chunking for large documents
  const chunks = chunkText(combinedText, 6500, 350).slice(0, 6);
  const chunkSummaries = [];
  let totalTokens = 0;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunkPrompt = `You are processing part ${i + 1} of ${chunks.length} of a large document.
Extract all key facts, entities, dates, names, arguments, and dense concepts relevant to this task: "${instruction}"
Be concise but preserve exact names, dates, numbers, and terminology.

Chunk ${i + 1}:
${chunks[i]}`;

    const res = await generateCompletion({
      messages: [{ role: 'user', content: chunkPrompt }],
      moduleType: 'document',
      temperature: 0.2,
      maxTokens: 900,
    });
    totalTokens += res.tokensUsed || 0;
    chunkSummaries.push(`### Section ${i + 1} Extract\n${res.content}`);
  }

  const synthesisPrompt = `Using the extracted section notes below from the full document (${documents.map((d) => d.fileName).join(', ')}), produce the final complete response.

Task: ${instruction}

Extracted Section Notes:
${chunkSummaries.join('\n\n')}`;

  const finalRes = await generateCompletion({
    messages: [{ role: 'user', content: synthesisPrompt }],
    moduleType: 'document',
    temperature: 0.3,
    maxTokens: 2400,
  });

  return {
    content: finalRes.content,
    model: finalRes.model,
    tokensUsed: totalTokens + (finalRes.tokensUsed || 0),
    chunked: true,
    chunksProcessed: chunks.length,
  };
};
