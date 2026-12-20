import mongoose from 'mongoose';

const adminAccountSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  passwordSalt: { type: String, required: true },
  updatedAt: { type: Date, default: Date.now }
});

export default mongoose.models.AdminAccount ||
  mongoose.model('AdminAccount', adminAccountSchema);
