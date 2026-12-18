// Minimal zero-dependency argument parser for the finalizzze core CLI.
//
// parseArgs(argv, { boolean, value, multi }) -> { flags, positionals, rest }
// - boolean: flags that take no value (--json)
// - value:   flags that take one value (--run R1 or --run=R1)
// - multi:   flags that may repeat (--exclude a --exclude b)
// - everything after `--` goes to rest (a command to run).
export function parseArgs(argv, { boolean = [], value = [], multi = [] } = {}) {
  const flags = {};
  const positionals = [];
  let rest = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      rest = argv.slice(i + 1);
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      const inline = eq === -1 ? null : arg.slice(eq + 1);
      if (boolean.includes(name)) {
        if (inline !== null) throw new Error(`--${name} takes no value`);
        flags[name] = true;
      } else if (value.includes(name) || multi.includes(name)) {
        const v = inline ?? argv[++i];
        if (v === undefined) throw new Error(`--${name} needs a value`);
        if (multi.includes(name)) (flags[name] ??= []).push(v);
        else flags[name] = v;
      } else {
        throw new Error(`unknown option: --${name}`);
      }
    } else if (arg.startsWith('-') && arg !== '-') {
      throw new Error(`unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  return { flags, positionals, rest: rest ?? [] };
}
