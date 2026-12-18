// Executable source of truth for the high-confidence secret patterns.
// skills/finalizzze-audit/references/secrets-patterns.md documents them.
//
// Test fixtures must assemble fake secrets at runtime
// (e.g. 'AKIA' + 'ABCDEFGHIJKLMNOP'): an inline matching literal would make
// this repository flag its own tests.
export const PATTERNS = [
  { name: 'aws-access-key', source: 'AKIA[0-9A-Z]{16}' },
  { name: 'openai-key', source: 'sk-[A-Za-z0-9]{20,}' },
  { name: 'github-token', source: 'ghp_[A-Za-z0-9]{36}' },
  { name: 'github-fine-grained-token', source: 'github_pat_[A-Za-z0-9_]{22,}' },
  { name: 'slack-token', source: 'xox[baprs]-[A-Za-z0-9-]{10,}' },
  { name: 'private-key', source: '-----BEGIN (RSA|EC|OPENSSH|DSA) PRIVATE KEY-----' },
  { name: 'google-api-key', source: 'AIza[0-9A-Za-z_-]{35}' },
  { name: 'stripe-key', source: 'sk_live_[0-9A-Za-z]{24,}' },
  { name: 'sendgrid-key', source: 'SG\\.[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}' },
];
