import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserId } from '../preview/browser-id.mjs';
test('局域网 HTTP 缺少 randomUUID 时仍能生成安全的独立操作编号', () => {
  const cryptoWithoutUUID = { getRandomValues: bytes => crypto.getRandomValues(bytes) };
  const ids = new Set(Array.from({ length: 500 }, () => browserId(cryptoWithoutUUID)));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.throws(() => browserId({}), /浏览器/);
});
