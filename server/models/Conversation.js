import mongoose from 'mongoose';

const documentEntrySchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true },
    fileSize: { type: Number, default: 0 },
    fileType: { type: String, default: 'text/plain' },
    extractedText: { type: String, default: '' },
    wordCount: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const conversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      default: 'New Conversation',
      maxlength: 140,
    },
    moduleType: {
      type: String,
      enum: ['general', 'document', 'language', 'code'],
      default: 'general',
      index: true,
    },
    summary: {
      type: String,
      default: '',
    },
    summaryMessageCount: {
      type: Number,
      default: 0,
    },
    activeDocumentContext: {
      documents: {
        type: [documentEntrySchema],
        default: [],
      },
    },
    activeCodeContext: {
      language: { type: String, default: 'javascript' },
      fileName: { type: String, default: '' },
      code: { type: String, default: '' },
      lastOptimizedCode: { type: String, default: '' },
    },
    languageContext: {
      sourceLang: { type: String, default: 'auto' },
      targetLang: { type: String, default: 'Spanish' },
    },
    messageCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index({ userId: 1, updatedAt: -1 });
conversationSchema.index({ userId: 1, title: 'text' });

export const Conversation = mongoose.model('Conversation', conversationSchema);
