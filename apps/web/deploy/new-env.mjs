// Writes .env with fresh keys and passwords. Never overwrites one: the keys in it are what everybody is logged in with.
//   node new-env.mjs finely.example.ir                 this server's ports 80 and 443 are free
//   node new-env.mjs finely.example.ir --behind-proxy  another web server already has them; it passes requests on to 127.0.0.1:8088
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [domain, mode] = process.argv.slice(2); const file = path.join(import.meta.dirname, ".env"); const stop = (text) => { console.error(text); process.exit(1); };
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain ?? "") || mode && mode !== "--behind-proxy") stop("Usage: node new-env.mjs finely.example.ir [--behind-proxy]");
if (fs.existsSync(file)) stop(`${file} is already there. Move it away first if you really want new keys.`);
const word = (bytes = 24) => crypto.randomBytes(bytes).toString("hex"); const text = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const pair = () => crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });

const secret = word(32); const kid = word(8); const { kty, crv, x, y, d } = pair(); const shared = { kty: "oct", kid: word(8), alg: "HS256", k: text(secret) }; const open = { kty, crv, x, y, kid, alg: "ES256", use: "sig" };
const key = (role) => { const body = `${text({ alg: "HS256", typ: "JWT", kid: shared.kid })}.${text({ iss: "finely", role, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 10 * 365 * 86_400 })}`; return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`; };
const push = pair(); const behind = mode === "--behind-proxy";

fs.writeFileSync(file, `# Made by new-env.mjs. Secret: keep a copy somewhere safe, never in git.

# 1. Your Postgres. host.docker.internal is this server itself.
DB_HOST=host.docker.internal
DB_PORT=5432
DB_NAME=finely
# A superuser, for the two setup steps only. The app never uses it.
DB_ADMIN_USER=postgres
DB_ADMIN_PASSWORD=

# 2. The address.
SITE_URL=https://${domain}
${behind ? `GATEWAY_ADDRESS=:80
HTTP_BIND=127.0.0.1:8088
HTTPS_BIND=127.0.0.1:8443
TRUSTED_PROXIES=private_ranges
INSIDE_NAME=finely-gateway` : `GATEWAY_ADDRESS=${domain}
INSIDE_NAME=${domain}`}

# 3. Email, for "forgot my password" and for confirming an address. Until it is filled in, new accounts open without a confirmation.
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
# false after the lines above work.
MAIL_AUTOCONFIRM=true

# 4. Optional. DISABLE_SIGNUP=true closes sign-up. ADMIN_USER_IDS is your own id, shown on /app/health; without it nobody can connect the AI service.
DISABLE_SIGNUP=false
CONTACT=
ADMIN_USER_IDS=
ALERT_WEBHOOK_URL=

# 5. Made here. Changing these signs everybody out; ANON_KEY and VAPID_PUBLIC_KEY also need a new build.
DB_AUTH_PASSWORD=${word()}
DB_REST_PASSWORD=${word()}
JWT_SECRET=${secret}
JWT_KEYS='${JSON.stringify([{ ...open, d, key_ops: ["sign", "verify"] }, { ...shared, key_ops: ["verify"] }])}'
JWKS='${JSON.stringify({ keys: [open, shared] })}'
ANON_KEY=${key("anon")}
SERVICE_KEY=${key("service_role")}
VAPID_PUBLIC_KEY=${Buffer.concat([Buffer.from([4]), Buffer.from(push.x, "base64url"), Buffer.from(push.y, "base64url")]).toString("base64url")}
VAPID_PRIVATE_KEY=${push.d}
CRON_SECRET=${word()}
`, { mode: 0o600 });
console.log(`Wrote ${file}. Now fill in DB_ADMIN_PASSWORD.`);
