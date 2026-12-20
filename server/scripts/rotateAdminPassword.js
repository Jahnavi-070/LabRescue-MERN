import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDatabase } from '../src/config/db.js';
import AdminAccount from '../src/models/AdminAccount.js';
import Session from '../src/models/Session.js';
import { rotateAdministratorPassword } from '../src/services/adminService.js';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') });

async function rotate() {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD_NEW;
  if (!password) {
    throw new Error('Set ADMIN_PASSWORD_NEW in the process environment before running this command.');
  }

  await connectDatabase();
  try {
    const result = await rotateAdministratorPassword({
      username,
      password,
      AdminAccount,
      Session
    });
    console.log(`Administrator password rotated for ${result.username}; existing sessions were invalidated.`);
  } finally {
    await mongoose.disconnect();
  }
}

rotate().catch((error) => {
  console.error(`Administrator password rotation failed: ${error.message}`);
  process.exitCode = 1;
});
