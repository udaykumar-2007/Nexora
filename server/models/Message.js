import mongoose from 'mongoose';

const attachmentSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true },
    fileSize: { type: Number, default: 0 },
    mimeType: { type: String, default: '' },
    kind: {
      type: String,
      enum: ['document', 'code', 'audio'],
      default: 'document',
    },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    keywords: {
      type: [String],
      default: [],
    },
    metadata: {
      model: { type: String, default: '' },
      action: { type: String, default: '' },
      tokensUsed: { type: Number, default: 0 },
      sourceLang: { type: String, default: '' },
      targetLang: { type: String, default: '' },
      transcription: { type: String, default: '' },
      audioDataUrl: { type: String, default: '' },
      structuredData: { type: mongoose.Schema.Types.Mixed, default: null },
    },
  },
  {
    timestamps: true,
  }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });

export const Message = mongoose.model('Message', messageSchema);
