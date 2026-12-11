import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { evaluatePassword } from '../utils/passwordValidator.js';
import { chunkText, extractTextFromCodeFile, extractTextFromDocument } from '../utils/fileParser.js';
import { extractKeywords } from '../services/memoryService.js';

test('evaluatePassword enforces all complexity rules and computes strength levels', () => {
  const weak = evaluatePassword('abc');
  assert.equal(weak.isValid, false);
  assert.equal(weak.strength, 'Weak');

  const medium = evaluatePassword('Abcd1234');
  assert.equal(medium.isValid, false);
  assert.equal(medium.strength, 'Medium');
  assert.equal(medium.checks.hasSpecialChar, false);

  const strong = evaluatePassword('Example@1');
  assert.equal(strong.isValid, true);
  assert.equal(strong.strength, 'Strong');

  const veryStrong = evaluatePassword('Example@12345');
  assert.equal(veryStrong.isValid, true);
  assert.equal(veryStrong.strength, 'Very Strong');
});

test('chunkText splits large text cleanly with overlap', () => {
  const longText = 'Paragraph one sentence. '.repeat(400);
  const chunks = chunkText(longText, 1200, 100);
  assert.ok(chunks.length > 3);
  assert.ok(chunks.every((c) => c.length <= 1250));
});

test('fileParser extracts TXT/code files and rejects unsupported extensions', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-test-'));
  const txtFile = path.join(tmpDir, 'sample.txt');
  const pyFile = path.join(tmpDir, 'script.py');
  const badFile = path.join(tmpDir, 'archive.exe');

  await fs.writeFile(txtFile, 'Nexora AI intelligent document text extraction check.', 'utf-8');
  await fs.writeFile(pyFile, 'def greet(name):\n    return f"Hello {name}"\n', 'utf-8');
  await fs.writeFile(badFile, 'binary', 'utf-8');

  const docResult = await extractTextFromDocument(txtFile, 'sample.txt');
  assert.equal(docResult.wordCount, 7);
  assert.match(docResult.text, /Nexora AI/);

  const codeResult = await extractTextFromCodeFile(pyFile, 'script.py');
  assert.equal(codeResult.language, 'python');
  assert.match(codeResult.code, /def greet/);

  await assert.rejects(
    () => extractTextFromDocument(badFile, 'archive.exe'),
    (err) => err.code === 'UNSUPPORTED_FILE'
  );

  await fs.rm(tmpDir, { recursive: true, force: true });
});

test('extractKeywords ignores stop words and ranks salient terms', () => {
  const kw = extractKeywords('Optimize the MongoDB database query and reduce database latency in Express', 5);
  assert.ok(kw.includes('database'));
  assert.ok(!kw.includes('the'));
});
