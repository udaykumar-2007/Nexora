import { Router } from 'express';
import { uploadCodeFile, reviewCode } from '../controllers/codeController.js';
import { protect } from '../middleware/authMiddleware.js';
import { uploadCode } from '../middleware/uploadMiddleware.js';
import { aiLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(protect);

router.post('/upload', uploadCode.single('file'), uploadCodeFile);
router.post('/review', aiLimiter, reviewCode);

export default router;
