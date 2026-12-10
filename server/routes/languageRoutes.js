import { Router } from 'express';
import {
  processLanguage,
  transcribeAudio,
  getVoices,
  textToSpeech,
  speechToSpeechPipeline,
} from '../controllers/languageController.js';
import { protect } from '../middleware/authMiddleware.js';
import { uploadAudio, uploadDocuments } from '../middleware/uploadMiddleware.js';
import { aiLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(protect);

router.post('/process', aiLimiter, uploadDocuments.single('file'), processLanguage);
router.post('/transcribe', aiLimiter, uploadAudio.single('audio'), transcribeAudio);
router.get('/voices', getVoices);
router.post('/tts', aiLimiter, textToSpeech);
router.post('/speech-to-speech', aiLimiter, uploadAudio.single('audio'), speechToSpeechPipeline);

export default router;
