import mongoose from 'mongoose';

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('MONGODB_URI is required. Set it in the server environment.');
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB.');
}

export function getDatabaseStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

export function getTestDatabaseUri() {
  const uri = process.env.MONGODB_URI_TEST;
  if (!uri) {
    throw new Error('MONGODB_URI_TEST is required for test database operations.');
  }

  const applicationUri = process.env.MONGODB_URI;
  if (applicationUri && uri === applicationUri) {
    throw new Error('MONGODB_URI_TEST must not equal MONGODB_URI.');
  }

  let testDatabaseName = '';
  let applicationDatabaseName = '';
  try {
    testDatabaseName = new URL(uri).pathname.replace(/^\//, '').split('?')[0];
    if (applicationUri) {
      applicationDatabaseName = new URL(applicationUri).pathname.replace(/^\//, '').split('?')[0];
    }
  } catch {
    const testMatch = uri.match(/\/([^/?]+)(?:\?|$)/);
    const appMatch = applicationUri?.match(/\/([^/?]+)(?:\?|$)/);
    testDatabaseName = testMatch?.[1] || '';
    applicationDatabaseName = appMatch?.[1] || '';
  }

  if (!testDatabaseName || /labrescue$/i.test(testDatabaseName)) {
    throw new Error('MONGODB_URI_TEST must use a dedicated isolated test database name.');
  }
  if (applicationDatabaseName && testDatabaseName === applicationDatabaseName) {
    throw new Error('MONGODB_URI_TEST must not use the application database.');
  }
  return uri;
}
