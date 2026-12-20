import mongoose from 'mongoose';

const loginAttemptSchema = new mongoose.Schema({
  ip: { type: String, required: true, unique: true },
  count: { type: Number, required: true, default: 0 },
  resetAt: { type: Date, required: true, index: { expires: 0 } }
});

export default mongoose.models.LoginAttempt ||
  mongoose.model('LoginAttempt', loginAttemptSchema);
