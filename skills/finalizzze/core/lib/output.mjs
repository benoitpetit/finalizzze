// Output helpers shared by every finalizzze core command.
// Human text goes to stdout, diagnostics to stderr, machine output is JSON
// with a "schema" field so consumers can version it.
export function createIo({ stdout = process.stdout, stderr = process.stderr } = {}) {
  return {
    out: (line = '') => stdout.write(`${line}\n`),
    err: (line = '') => stderr.write(`${line}\n`),
    json: (value) => stdout.write(`${JSON.stringify(value, null, 2)}\n`),
  };
}
