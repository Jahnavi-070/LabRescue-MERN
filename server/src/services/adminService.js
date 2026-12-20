import mongoose from 'mongoose';
import { AppError } from '../middleware/AppError.js';
import { hashPassword } from './passwordService.js';

export async function rotateAdministratorPassword({
  username,
  password,
  AdminAccount,
  Session,
  mongooseClient = mongoose
}) {
  const normalizedUsername = typeof username === 'string'
    ? username.trim().toLowerCase()
    : '';
  if (!normalizedUsername) {
    throw new AppError(400, 'ADMIN_USERNAME is required.');
  }
  if (typeof password !== 'string' || password.length < 16) {
    throw new AppError(400, 'ADMIN_PASSWORD_NEW must contain at least 16 characters.');
  }

  const { hash, salt } = hashPassword(password);
  const session = await mongooseClient.startSession();
  try {
    let rotatedUsername;
    await session.withTransaction(async () => {
      const account = await AdminAccount.findOne({ username: normalizedUsername }).session(session);
      if (!account) {
        throw new AppError(404, 'The configured administrator account was not found.');
      }
      account.passwordHash = hash;
      account.passwordSalt = salt;
      account.updatedAt = new Date();
      await account.save({ session });
      await Session.deleteMany({ username: normalizedUsername }, { session });
      rotatedUsername = normalizedUsername;
    });
    return { username: rotatedUsername };
  } finally {
    await session.endSession();
  }
}
