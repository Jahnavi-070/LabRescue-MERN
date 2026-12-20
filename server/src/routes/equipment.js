import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  getEquipment,
  listEquipment,
  patchEquipment,
  postEquipment,
  validateEquipmentBody
} from '../controllers/equipmentController.js';

const router = Router();

router.get('/', asyncHandler(listEquipment));
router.post('/', validateEquipmentBody(), asyncHandler(postEquipment));
router.get('/:id', asyncHandler(getEquipment));
router.patch('/:id', validateEquipmentBody({ partial: true }), asyncHandler(patchEquipment));

export default router;
