import { Router } from 'express';
import {
  uploadAndAnalyzeDocuments,
  runDocumentAction,
  removeDocumentFromConversation,
} from '../controllers/documentController.js';
import { protect } from '../middleware/authMiddleware.js';
import { uploadDocuments } from '../middleware/uploadMiddleware.js';
import { aiLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(protect);

router.post('/upload', aiLimiter, uploadDocuments.array('files', 5), uploadAndAnalyzeDocuments);
router.post('/action', aiLimiter, runDocumentAction);
router.delete('/:conversationId/docs/:docId', removeDocumentFromConversation);

export default router;
