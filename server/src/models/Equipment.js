import mongoose from 'mongoose';

const equipmentSchema = new mongoose.Schema({
  assetTag: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    unique: true,
    maxlength: 40
  },
  seedKey: { type: String, trim: true, unique: true, sparse: true },
  recordOrigin: { type: String, enum: ['operational', 'demo', 'verification'] },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  labName: { type: String, required: true, trim: true, maxlength: 120 },
  location: { type: String, required: true, trim: true, maxlength: 120 },
  manufacturer: { type: String, trim: true, maxlength: 120 },
  model: { type: String, trim: true, maxlength: 120 },
  serialNumber: { type: String, trim: true, maxlength: 120 },
  criticality: { type: Number, required: true, min: 1, max: 5, default: 3 },
  status: {
    type: String,
    enum: ['operational', 'under_repair', 'retired'],
    default: 'operational',
    required: true
  }
}, { timestamps: true });

export default mongoose.model('Equipment', equipmentSchema);
