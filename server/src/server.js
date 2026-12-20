import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') });

const [{ default: app }, { connectDatabase }, { ensureAdminAccount }] = await Promise.all([
  import('./app.js'),
  import('./config/db.js'),
  import('./controllers/authController.js')
]);

const port = Number(process.env.PORT) || 5000;

app.listen(port, () => {
  console.log(`LabRescue API listening on port ${port}.`);
});

connectDatabase()
  .then(() => ensureAdminAccount())
  .catch((error) => {
  console.error(`MongoDB connection failed: ${error.message}`);
});
