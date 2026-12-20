import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';

test('database connection accepts local and Atlas MongoDB URIs', async () => {
  const originalUri = process.env.MONGODB_URI;
  const originalConnect = mongoose.connect;
  const requestedUris = [];
  mongoose.connect = async (uri) => {
    requestedUris.push(uri);
    return mongoose;
  };

  try {
    for (const uri of [
      'mongodb://127.0.0.1:27017/labrescue',
      'mongodb+srv://example.invalid/labrescue'
    ]) {
      process.env.MONGODB_URI = uri;
      await connectDatabase();
    }

    assert.deepEqual(requestedUris, [
      'mongodb://127.0.0.1:27017/labrescue',
      'mongodb+srv://example.invalid/labrescue'
    ]);
  } finally {
    mongoose.connect = originalConnect;
    if (originalUri === undefined) {
      delete process.env.MONGODB_URI;
    } else {
      process.env.MONGODB_URI = originalUri;
    }
  }
});

test('health endpoint reports the database connection state', async () => {
  const server = app.listen(0);
  await once(server, 'listening');

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.deepEqual(body, { status: 'unavailable', database: 'disconnected' });
  } finally {
    server.close();
    await once(server, 'close');
  }
});
