import test from 'node:test';
import assert from 'node:assert/strict';
import { isSecretPath } from './secrets.ts';

test('isSecretPath blocks environment files and credential formats', () => {
  const blocked = [
    '.env',
    '.env.local',
    'config/.env.production',
    'server/private.pem',
    'keys/api.key',
    'certs/identity.p12',
    'id_rsa',
    '.ssh/id_ed25519',
    '.aws/credentials',
    '.npmrc',
    '.config/gcloud/application_default_credentials.json',
  ];
  for (const filePath of blocked) {
    assert.equal(isSecretPath(filePath), true, `expected ${filePath} to be blocked`);
  }
});

test('isSecretPath keeps source files and env templates', () => {
  const allowed = ['src/index.ts', 'README.md', 'package.json', '.env.example', 'docs/.env.sample'];
  for (const filePath of allowed) {
    assert.equal(isSecretPath(filePath), false, `expected ${filePath} to be allowed`);
  }
});
