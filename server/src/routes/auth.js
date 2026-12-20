import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, requireCsrf } from '../middleware/auth.js';
import { getCsrf, login, logout, me } from '../controllers/authController.js';

const router = Router();
router.get('/csrf', getCsrf);
router.post('/login', asyncHandler((req, res) => login(req, res)));
router.get('/me', asyncHandler(requireAuth), asyncHandler(me));
router.post('/logout', asyncHandler(requireAuth), requireCsrf, asyncHandler(logout));
export default router;
