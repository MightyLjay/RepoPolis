// Keeps passwords and keys out of anything we send to the AI. It runs twice for picked folders:
// in the browser before sending, and again on the server.

const SECRET_FILES = [
  /^\.env(\..+)?$/, /\.env$/, /^\.envrc$/, // settings that stay on one computer
  /\.(pem|key|p8|p12|pfx|jks|keystore|ppk|kdbx?|ovpn|tfstate|tfvars)$/, /^id_(rsa|dsa|ecdsa|ed25519)/, // keys
  /^\.?(npmrc|pypirc|netrc|htpasswd|pgpass|dockercfg|dockerconfigjson|git-credentials|s3cfg|boto|vault_pass)$/, /^kubeconfig$/, /^auth\.json$/, /^wp-config\.php$/,
  /^(credentials|secrets?)(\.(json|ya?ml|toml|ini|txt|cfg|conf|properties|xml|enc|csv|yml\.enc))?$/, /service[-_]?account.*\.json$/, /^client_secret.*\.json$/, /adminsdk.*\.json$/,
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
const SECRET_NAME = "(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|account[-_]?key|auth[-_]?key|encryption[-_]?key|signing[-_]?key|credentials?)";
/** Every way we know to write a name with its secret. The part before the secret stays, so the code can still be explained. */
const NAMED = [
  // password = "hunter22", API_KEY: 'abc', "secret" => "…", const token: string = "…", process.env.SECRET || "…"
  new RegExp(`(${SECRET_NAME}[\\w-]{0,100}["'\`]?\\]?\\)?\\s{0,50}(?::\\s{0,20}[\\w<>|&. ]{1,60}=|:=|=>|\\|\\||\\?\\?|[:=])\\s{0,50}[bru]?)(["'\`])((?:(?!\\2)[^\\n]){4,})\\2`, "gi"),
  // var token string = "hunter22"
  new RegExp(`(${SECRET_NAME}[\\w-]{0,30}[ \\t]{1,5}[\\w.]{1,20}[ \\t]{0,5}=[ \\t]{0,5}["'])([^"'\\n]{4,})`, "gi"),
  // define('DB_PASSWORD', 'hunter22'), os.environ.get("SECRET_KEY", "abc")
  new RegExp(`((["'])[\\w.-]{0,100}${SECRET_NAME}[\\w.-]{0,100}\\2\\s{0,50},\\s{0,50}["'])([^"'\\n]{4,})`, "gi"),
  // <add key="ApiToken" value="hunter22" />
  new RegExp(`(${SECRET_NAME}[\\w.-]{0,100}["']\\s{1,20}value\\s{0,5}=\\s{0,5}["'])([^"'\\n]{4,})`, "gi"),
  // login --password hunter22
  new RegExp(`(--[\\w-]{0,50}${SECRET_NAME}(?: {1,5}|=))([^\\s"'\`$<>[\\]{}()-][^\\s"'\`]{3,})`, "gi"),
  // <password>hunter22</password>
  new RegExp(`(<[\\w:.-]{0,100}${SECRET_NAME}[\\w:.-]{0,100}>\\s{0,50})([^<>\\s][^<>\\n]{3,})(?=</)`, "gi"),
  // Server=db;User Id=sa;Password=hunter22;
  /((?:^|[;"'?& ])(?:password|pwd|accountkey|sharedaccesskey|access_token|client_secret|api_key)\s{0,5}=\s{0,5})([^\s;"'&<>()[\]{}$]{4,})(?=[;"'&\s]|$)/gim,
  // Without quotes in a settings file: DB_PASSWORD=hunter22, "- POSTGRES_PASSWORD=hunter22", and "password: hunter22 # change me"
  /^([ \t]*(?:-[ \t]+)?(?:export[ \t]+|set[ \t]+|ENV[ \t]+|ARG[ \t]+)?[\w.-]{0,100}(?:PASSWORD|PASSWD|PASSPHRASE|SECRET|TOKEN|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|_PASS|_PWD)[\w.-]{0,100}[ \t]*[:=][ \t]*)([^\s"'`#(){}[\],;<>$]{6,})(?=[ \t]*(?:#.*)?\r?$)/gim,
];
const LOGIN_IN_URL = /(\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:/@"'`]{0,300}:)([^\s@/"'`]+)(@)/gi;
const LONG_WORD = /[A-Za-z0-9+/_=-]{32,}/g;

/** Replaces likely passwords, keys and tokens with "[hidden]". It may hide too much, never on purpose too little. */
export function hideSecrets(text: string): string {
  // A key can be 30 lines long. Keep the line count, so the line numbers of functions still fit.
  for (const pattern of KNOWN_KEYS) text = text.replace(pattern, (key) => HIDDEN + "\n".repeat(key.split("\n").length - 1));
  text = text.replace(LOGIN_IN_URL, `$1${HIDDEN}$3`);
  const [quoted, ...others] = NAMED;
  text = text.replace(quoted, (_, before, quote) => before + quote + HIDDEN + quote);
  for (const pattern of others) text = text.replace(pattern, (_, before) => before + HIDDEN);
  return text.replace(LONG_WORD, (word) => (looksRandom(word) ? HIDDEN : word));
}

/** Long, mixed and without readable words: more likely a key than a name. File paths don't count. */
function looksRandom(word: string): boolean {
  if (word.split("/").length > 3) return false;
  const digits = word.replace(/\D/g, "").length;
  if (/^[a-f0-9]+$/i.test(word)) return digits > 6; // keys and checksums written in hex
  if (!/[a-z]/.test(word) || !/[A-Z]/.test(word) || digits < 4) return false;
  return new Set(word).size >= 16;
}
