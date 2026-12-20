import { Router } from 'express';
import { getAnalyticsSummary } from '../controllers/analyticsController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();

router.get('/summary', asyncHandler(getAnalyticsSummary));

export default router;
