import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  csrfToken: { type: String, required: true },
  username: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});

export default mongoose.models.Session ||
  mongoose.model('Session', sessionSchema);
