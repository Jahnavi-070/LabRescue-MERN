import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  getFault,
  listFaults,
  patchFaultStatus,
  postFault,
  validateFaultBody,
  validateFaultStatusBody
} from '../controllers/faultController.js';

const router = Router();

router.get('/', asyncHandler(listFaults));
router.post('/', validateFaultBody, asyncHandler(postFault));
router.get('/:id', asyncHandler(getFault));
router.patch('/:id/status', validateFaultStatusBody, asyncHandler(patchFaultStatus));

export default router;
