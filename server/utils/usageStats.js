import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';

export const getUserUsageStats = async (userId) => {
  const [totalConversations, totalMessages, moduleStats] = await Promise.all([
    Conversation.countDocuments({ userId }),
    Message.countDocuments({ userId }),
    Conversation.aggregate([
      { $match: { userId } },
      { $group: { _id: '$moduleType', count: { $sum: 1 } } },
    ]),
  ]);

  const byModule = { general: 0, document: 0, language: 0, code: 0 };
  for (const item of moduleStats) {
    if (item._id in byModule) byModule[item._id] = item.count;
  }

  return {
    totalConversations,
    totalMessages,
    byModule,
  };
};
