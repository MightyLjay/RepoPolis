// Keeps passwords and keys out of anything we send to the AI. It runs twice for picked folders:
// in the browser before sending, and again on the server.

const SECRET_FILES = [
  /^\.env(\..+)?$/, /\.(pem|key|p12|pfx|jks|keystore|ppk|kdbx|tfstate|tfvars)$/, /^id_(rsa|dsa|ecdsa|ed25519)/,
  /^\.(npmrc|pypirc|netrc|htpasswd|pgpass|dockercfg)$/, /^(credentials|secrets?)(\.(json|ya?ml|toml|ini|txt|cfg|conf|properties|xml|enc|csv))?$/, /service[-_]?account.*\.json$/, /^kubeconfig$/,
];
const SAFE_EXAMPLES = /\.(example|sample|template|dist)$/;

/** True for files that usually hold secrets, such as ".env". Their names and contents are never sent. */
export function isSecretFile(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  return !SAFE_EXAMPLES.test(name) && SECRET_FILES.some((pattern) => pattern.test(name));
}

const HIDDEN = "[hidden]";
const KNOWN_KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, // Amazon
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, /\bgithub_pat_\w{20,}\b/g, /\bglpat-[\w-]{16,}/g, // GitHub and GitLab
  /\b(sk|pk|rk)[-_](live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{16,}/g, // Stripe and AI services
  /\bAIza[\w-]{30,}/g, /\bya29\.[\w-]{20,}/g, // Google
  /\bxox[abeoprs]-[\w-]{10,}/g, /\bnpm_[A-Za-z0-9]{30,}\b/g, /\bSG\.[\w-]{16,}\.[\w-]{16,}/g, // Slack, npm, SendGrid
  /\beyJ[\w-]{8,5000}\.[\w-]{8,5000}\.[\w-]*/g, // login tokens (JWT)
];
// password = "hunter22", API_KEY: 'abc', "secret": "…", and the same without quotes in settings files
const NAMED_VALUE = /((?:pass(?:word|wd|phrase)?|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|client[-_]?secret|auth[-_]?key|credentials?)[\w-]{0,100}["']?\s{0,50}(?::=|=>|[:=])\s{0,50})(["'`])([^"'`\n]{4,})\2/gi;
const BARE_VALUE = /^([ \t]*(?:export[ \t]+)?[\w.-]{0,100}(?:PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY)[\w.-]{0,100}[ \t]*[:=][ \t]*)([^\s"'`#(){}[\],;]{6,})[ \t]*\r?$/gim;
const LOGIN_IN_URL = /(\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:/@"'`]{0,300}:)([^\s@/"'`]+)(@)/gi;
const LONG_WORD = /[A-Za-z0-9+/_=-]{32,}/g;

/** Replaces likely passwords, keys and tokens with "[hidden]". It may hide too much, never on purpose too little. */
export function hideSecrets(text: string): string {
  for (const pattern of KNOWN_KEYS) text = text.replace(pattern, HIDDEN);
  return text
    .replace(LOGIN_IN_URL, `$1${HIDDEN}$3`)
    .replace(NAMED_VALUE, (_, before, quote) => before + quote + HIDDEN + quote)
    .replace(BARE_VALUE, `$1${HIDDEN}`)
    .replace(LONG_WORD, (word) => (looksRandom(word) ? HIDDEN : word));
}

/** Long, mixed and without readable words: more likely a key than a name. File paths don't count. */
function looksRandom(word: string): boolean {
  if (word.split("/").length > 3) return false;
  const digits = word.replace(/\D/g, "").length;
  if (/^[a-f0-9]+$/i.test(word)) return digits > 6; // keys and checksums written in hex
  if (!/[a-z]/.test(word) || !/[A-Z]/.test(word) || digits < 4) return false;
  return new Set(word).size >= 16;
}
