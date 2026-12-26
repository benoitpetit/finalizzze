// Project configuration (finalizzze.config.json): profiles and their settings.
// Precedence: CLI flag > config file > default.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from './args.js';

export const PROFILES = ['quick', 'standard', 'strict'];

export const DEFAULT_CONFIG = {
  profile: 'standard',
  checks: [],
  components: [],
  protectedPaths: [],
  ignorePaths: [],
  docsLanguage: null,
  license: null,
};

export function readConfigFile(path) {
  if (!path || !existsSync(path)) return { config: null, error: null };
  try {
    return { config: JSON.parse(readFileSync(path, 'utf8')), error: null };
  } catch (e) {
    return { config: null, error: `invalid JSON in ${path}: ${e.message}` };
  }
}

// Strict loading for the commands that act on the config: an invalid file is
// an error (exit 2 before any action), never silently replaced by defaults.
export function loadConfigStrict(path) {
  if (!path || !existsSync(path)) return { config: null, error: null };
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return { config: null, error: `invalid JSON in ${path}: ${e.message}` };
  }
  const { errors } = validateConfig(raw);
  if (errors.length) return { config: null, error: `invalid config in ${path}: ${errors.join('; ')}` };
  return { config: raw, error: null };
}

// Single profile resolution: CLI flag > config file > default.
export function resolveProfile(explicit, config) {
  return explicit ?? config?.profile ?? 'standard';
}

// Validates a root string-array key (`ignorePaths`/`protectedPaths`) and
// returns the error message or null. The one shape rule is shared so scope
// rejects exactly what the rest of the core rejects, with the same text.
export function validateStringArray(cfg, key) {
  const value = cfg?.[key];
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) return `${key} must be an array of strings`;
  return null;
}

export function validateConfig(cfg) {
  const errors = [];
  const warnings = [];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return { errors: ['config must be a JSON object'], warnings };
  }
  for (const key of Object.keys(cfg)) {
    if (!(key in DEFAULT_CONFIG)) warnings.push(`unknown key: ${key}`);
  }
  if (cfg.profile !== undefined && !PROFILES.includes(cfg.profile)) {
    errors.push(`profile must be one of ${PROFILES.join(', ')}`);
  }
  if (cfg.checks !== undefined) {
    if (!Array.isArray(cfg.checks)) errors.push('checks must be an array');
    else {
      cfg.checks.forEach((item, i) => {
        if (typeof item === 'string') return;
        if (!item || typeof item !== 'object' || typeof item.command !== 'string') {
          errors.push(`checks[${i}] must be a string or {command, cwd?}`);
        } else if (item.cwd !== undefined && typeof item.cwd !== 'string') {
          errors.push(`checks[${i}].cwd must be a string`);
        }
      });
    }
  }
  for (const key of ['protectedPaths', 'ignorePaths']) {
    const error = validateStringArray(cfg, key);
    if (error) errors.push(error);
  }
  if (cfg.components !== undefined) {
    if (!Array.isArray(cfg.components)) errors.push('components must be an array');
    else cfg.components.forEach((item, i) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(`components[${i}] must be an object`);
        return;
      }
      if (typeof item.path !== 'string' || !item.path) errors.push(`components[${i}].path must be a non-empty string`);
      if (item.checks !== undefined) {
        if (!Array.isArray(item.checks)) errors.push(`components[${i}].checks must be an array`);
        else item.checks.forEach((check, j) => {
          const valid = typeof check === 'string' || (check && typeof check === 'object' && typeof check.command === 'string');
          if (!valid) errors.push(`components[${i}].checks[${j}] must be a string or {command, cwd?}`);
          else if (check.cwd !== undefined && typeof check.cwd !== 'string') {
            errors.push(`components[${i}].checks[${j}].cwd must be a string`);
          }
        });
      }
    });
  }
  if (cfg.docsLanguage !== undefined && typeof cfg.docsLanguage !== 'string') {
    errors.push('docsLanguage must be a string');
  }
  if (cfg.license !== undefined && typeof cfg.license !== 'string') {
    errors.push('license must be a string (an SPDX id or a name)');
  }
  return { errors, warnings };
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json'], value: ['path'] });
  } catch (e) {
    io.err(`config: ${e.message}`);
    return 2;
  }
  const [sub] = parsed.positionals;
  const path = parsed.flags.path ?? join(process.cwd(), 'finalizzze.config.json');
  const { config, error } = readConfigFile(path);

  if (sub === 'show') {
    if (error) {
      io.err(`config: ${error}`);
      return 2;
    }
    const effective = { ...DEFAULT_CONFIG, ...(config ?? {}) };
    if (parsed.flags.json) {
      io.json({ schema: 1, path, exists: config !== null, config: effective });
    } else {
      for (const [key, value] of Object.entries(effective)) io.out(`${key}: ${JSON.stringify(value)}`);
    }
    return 0;
  }

  if (sub === 'validate') {
    if (error) {
      io.err(`config: ${error}`);
      return 2;
    }
    const { errors, warnings } = validateConfig(config ?? {});
    for (const w of warnings) io.err(`warning: ${w}`);
    for (const e of errors) io.err(`error: ${e}`);
    if (parsed.flags.json) {
      io.json({ schema: 1, ok: errors.length === 0, path, exists: config !== null, errors, warnings });
    } else {
      io.out(`${path}: ${errors.length ? `${errors.length} error(s)` : 'valid'}${warnings.length ? `, ${warnings.length} warning(s)` : ''}`);
    }
    return errors.length ? 2 : 0;
  }

  io.err(`config: unknown subcommand: ${sub ?? '(none)'} (expected show or validate)`);
  return 2;
}
