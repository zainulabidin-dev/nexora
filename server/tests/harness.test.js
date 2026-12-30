// Meta-test: prove the test harness/runner can actually fail.
//
// A suite that cannot fail proves nothing. This runs two throwaway test
// files through the same `node --test` runner the real suites use — one
// with a deliberately wrong expectation, one correct — and asserts the
// exit codes differ. Files live in a fresh temp dir and are removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

function runNodeTest(file) {
  return new Promise((resolve) => {
    // Strip NODE_TEST_CONTEXT: inherited from this runner, it would make the
    // child report over IPC and exit 0 even when its test fails.
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    execFile(process.execPath, ['--test', file], { timeout: 30000, env }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, output: `${stdout}\n${stderr}` });
    });
  });
}

test('the runner fails a wrong expectation and passes a right one', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nexora-harness-proof-'));
  try {
    const failing = path.join(dir, 'deliberately-wrong.test.js');
    await writeFile(
      failing,
      [
        "import { test } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "test('deliberately wrong', () => { assert.equal(1 + 1, 3); });",
        '',
      ].join('\n'),
    );
    const failed = await runNodeTest(failing);
    assert.notEqual(failed.code, 0, 'a wrong expectation must produce a non-zero exit');
    assert.match(failed.output, /deliberately wrong/);
    assert.match(failed.output, /fail/i);

    const passing = path.join(dir, 'deliberately-right.test.js');
    await writeFile(
      passing,
      [
        "import { test } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "test('deliberately right', () => { assert.equal(1 + 1, 2); });",
        '',
      ].join('\n'),
    );
    const passed = await runNodeTest(passing);
    assert.equal(passed.code, 0, passed.output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
