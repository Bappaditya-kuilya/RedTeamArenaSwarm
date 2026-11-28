const SECRET_BASENAMES = new Set([
  '.npmrc',
  '.netrc',
  '.htpasswd',
  '.git-credentials',
  'credentials',
  'credentials.json',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
]);

const SECRET_SUFFIXES = ['.pem', '.key', '.p12', '.pfx', '.kdbx', '.keystore', '.jks'];
const SECRET_DIRS = new Set(['.ssh', '.aws', '.kube', '.docker', '.config', '.gnupg']);
const ENV_TEMPLATES = new Set(['.env.example', '.env.sample']);

export function isSecretPath(relPath: string): boolean {
  const parts = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length === 0) return false;

  const base = parts[parts.length - 1].toLowerCase();
  if (parts.slice(0, -1).some((part) => SECRET_DIRS.has(part.toLowerCase()))) return true;
  if (ENV_TEMPLATES.has(base)) return false;
  if (base.startsWith('.env')) return true;
  if (SECRET_BASENAMES.has(base)) return true;
  return SECRET_SUFFIXES.some((suffix) => base.endsWith(suffix));
}
