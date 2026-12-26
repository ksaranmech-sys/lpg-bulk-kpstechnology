const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');

// env.js validates at require time, so each case loads it in a fresh process with production settings.
function loadConfigInProduction(storageEnv) {
  return spawnSync(process.execPath, ['-e', "require('./src/config/env')"], {
    cwd: path.resolve(__dirname, '..'),
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      MONGO_URI: 'mongodb://localhost:27017/test',
      JWT_SECRET: 'a'.repeat(48),
      JWT_REFRESH_SECRET: 'b'.repeat(48),
      ...storageEnv,
    },
  });
}

test('production refuses to start with local photo storage', () => {
  const result = loadConfigInProduction({ STORAGE_DRIVER: 'local' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /STORAGE_DRIVER must be "cloudinary"/);
});

test('production refuses cloudinary storage without CLOUDINARY_URL', () => {
  const result = loadConfigInProduction({ STORAGE_DRIVER: 'cloudinary', CLOUDINARY_URL: '' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /CLOUDINARY_URL is required/);
});

test('production starts with cloudinary storage configured', () => {
  const result = loadConfigInProduction({ STORAGE_DRIVER: 'cloudinary', CLOUDINARY_URL: 'cloudinary://key:secret@cloud' });
  assert.equal(result.status, 0, result.stderr);
});

test('production accepts cloudinary with stray whitespace or capitals from the host dashboard', () => {
  const result = loadConfigInProduction({ STORAGE_DRIVER: ' Cloudinary ', CLOUDINARY_URL: 'cloudinary://key:secret@cloud' });
  assert.equal(result.status, 0, result.stderr);
});
