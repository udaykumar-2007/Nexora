import { Router } from 'express';
import {
  listConversations,
  createConversation,
  getConversation,
  renameConversation,
  deleteConversation,
  clearConversationMessages,
  clearAllHistory,
  sendChatMessage,
  streamChatMessage,
  regenerateMessage,
} from '../controllers/chatController.js';
import { protect } from '../middleware/authMiddleware.js';
import { aiLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(protect);

router.get('/conversations', listConversations);
router.post('/conversations', createConversation);
router.get('/conversations/:id', getConversation);
router.patch('/conversations/:id', renameConversation);
router.delete('/conversations/:id', deleteConversation);
router.delete('/conversations/:id/messages', clearConversationMessages);
router.delete('/history', clearAllHistory);

router.post('/message', aiLimiter, sendChatMessage);
router.post('/stream', aiLimiter, streamChatMessage);
router.post('/conversations/:id/regenerate', aiLimiter, regenerateMessage);

export default router;
