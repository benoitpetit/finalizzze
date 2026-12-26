import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const created = [];

process.on('exit', (code) => {
  // Keep the directories when the run failed (or when asked), so the failing
  // test's temp files can still be inspected; print their paths to find them.
  if (code !== 0 || process.env.FINALIZZZE_KEEP_TMP) {
    if (created.length > 0) {
      const why = code !== 0 ? 'tests failed' : 'FINALIZZZE_KEEP_TMP is set';
      console.error(`finalizzze test temp dirs kept (${why}):\n${created.map((dir) => `  ${dir}`).join('\n')}`);
    }
    return;
  }
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

// Create a temp dir under os.tmpdir(); it is removed when the test file exits
// cleanly, so repeated `npm test` runs do not leak `finalizzze-*` directories.
export function tempDir(prefix = 'finalizzze-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  created.push(dir);
  return dir;
}
