// Runs the database and browser tests against a throwaway Postgres in Docker. Nothing here can reach a real project:
// the app is built with the address of the stand-in server.
//   bun run test:e2e                 everything
//   bun run test:e2e people spaces   only these files of specs/
//   options: --keep (leave it running), --no-build (use the last build), --database (only tests/database)
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Everything is started with the program that runs this file, so Bun alone is enough and Node works too.
const here = import.meta.dirname;
const root = path.resolve(here, "../..");
const flags = new Set(process.argv.slice(2).filter((item) => item.startsWith("--")));
const names = process.argv.slice(2).filter((item) => !item.startsWith("--"));
const all = fs.readdirSync(path.join(here, "specs")).map((file) => path.basename(file, ".mjs"));
// These time single animation frames, so they run by themselves and not at all on a shared CI machine.
const VISUAL = ["calendar", "no-flicker", "sidebar", "theme-fade"];
// Connects a service for the whole site, which would change the other tests.
const ALONE = ["ai", ...VISUAL];
// Goes back to an older database, which nothing after it could use.
const LAST = "before-update";
const wanted = names.length ? names : all.filter((name) => !process.env.CI || !VISUAL.includes(name));
const unknown = wanted.filter((name) => !all.includes(name));
if (unknown.length) throw Error(`No such test: ${unknown.join(", ")}. There are: ${all.join(", ")}`);

const DB = "finely-test-db";
const REST = "finely-test-rest";
const NET = "finely-test-net";
const secret = "0123456789abcdef0123456789abcdef";
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
// People's sessions are signed like in a new Supabase project, so the app can check them by itself.
const jwk = { ...crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }), kid: "test", alg: "ES256", use: "sig" };
fs.writeFileSync(path.join(out, "jwk.json"), JSON.stringify(jwk));
const publicKey = { ...jwk, d: undefined };
const keys = JSON.stringify({ keys: [publicKey, { kty: "oct", alg: "HS256", k: Buffer.from(secret).toString("base64url") }] });
const children = [];
const docker = (args, options = {}) => execFileSync("docker", args, { stdio: ["pipe", "pipe", "inherit"], ...options }).toString();
const quietly = (args) => {
  try {
    execFileSync("docker", args, { stdio: "ignore" });
  } catch {}
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, what) => {
  for (let tries = 0; tries < 240; tries++) {
    try {
      if (await check()) return;
    } catch {}
    await wait(250);
  }
  throw Error(`${what} did not start`);
};
const run = (command, args, options = {}) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], ...options });
    let output = "";
    child.stdout.on("data", (data) => (output += data));
    child.stderr.on("data", (data) => (output += data));
    child.on("close", (code) => resolve({ code, output }));
  });
const down = () => {
  for (const child of children) child.kill();
  quietly(["rm", "-f", REST, DB]);
  quietly(["network", "rm", NET]);
};
const token = (claims) => {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}`;
  return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
};

async function up() {
  down();
  docker(["network", "create", NET]);
  docker(["run", "-d", "--name", DB, "--network", NET, "-e", "POSTGRES_PASSWORD=x", "postgres:17", "-c", "fsync=off"]);
  await until(() => docker(["exec", DB, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"], { stdio: ["ignore", "pipe", "ignore"] }), "Postgres");
  const folder = path.join(root, "supabase/migrations");
  const migrations = fs.readdirSync(folder).filter((file) => file.endsWith(".sql")).sort();
  for (const file of [path.join(here, "stub.sql"), ...migrations.map((name) => path.join(folder, name))]) docker(["exec", "-i", DB, "psql", "-U", "postgres", "-q", "-v", "ON_ERROR_STOP=1", "-1"], { input: fs.readFileSync(file) });
  docker(["exec", "-i", DB, "psql", "-U", "postgres", "-q"], { input: "alter role authenticator reset pgrst.db_schemas;" });
  docker(["run", "-d", "--name", REST, "--network", NET, "-p", "127.0.0.1:3989:3000", "-e", `PGRST_DB_URI=postgres://authenticator:x@${DB}/postgres`, "-e", "PGRST_DB_SCHEMAS=public,finely", "-e", "PGRST_DB_ANON_ROLE=anon", "-e", `PGRST_JWT_SECRET=${keys}`, "-e", "PGRST_DB_MAX_ROWS=1000", "postgrest/postgrest:v18.0"]);
  await until(() => fetch("http://127.0.0.1:3989/"), "PostgREST");
}

let failed = [];
async function spec(name) {
  const begin = Date.now();
  const { code, output } = await run(process.execPath, [path.join(here, "specs", `${name}.mjs`)], { cwd: here, timeout: 240_000 });
  console.log(`\n── ${name}: ${code ? "FAILED" : "ok"} (${Math.round((Date.now() - begin) / 1000)}s)\n${code ? output : output.split("\n").filter((line) => line && !line.startsWith("PASS")).join("\n")}`);
  if (code) failed.push(name);
}

process.on("SIGINT", () => {
  down();
  process.exit(130);
});
try {
  await up();
  const database = await run("bun", ["test", "tests/database"]);
  console.log(database.output);
  if (database.code) failed.push("database");
  docker(["exec", "-i", DB, "psql", "-U", "postgres", "-q"], { input: "delete from auth.users" });
  if (!flags.has("--database")) {
    const file = path.join(out, "vapid.json");
    if (!fs.existsSync(file)) fs.writeFileSync(file, execFileSync(process.execPath, [path.join(root, "node_modules/.bin/web-push"), "generate-vapid-keys", "--json"]));
    const vapid = JSON.parse(fs.readFileSync(file, "utf8"));
    const env = {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost:3988",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fake",
      SUPABASE_SECRET_KEY: token({ role: "service_role", exp: 4_000_000_000 }),
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: "mailto:test@example.com",
      CRON_SECRET: "test-secret",
      PRICES_URL: "http://localhost:3988/__prices",
      ALERT_WEBHOOK_URL: "http://localhost:3988/__alert",
      ADMIN_USER_IDS: "00000000-0000-4000-8000-00000000ad31,00000000-0000-4000-8000-00000000ad32",
      // The push test receives messages on a local https server with its own certificate.
      NODE_TLS_REJECT_UNAUTHORIZED: "0",
    };
    const next = path.join(root, "node_modules/.bin/next");
    if (!flags.has("--no-build")) {
      const build = await run(process.execPath, [next, "build"], { env });
      if (build.code) throw Error(build.output.slice(-4000));
    }
    const log = (name) => fs.openSync(path.join(here, `out/${name}.log`), "w");
    const supabase = log("supabase");
    const app = log("next");
    children.push(spawn(process.execPath, [path.join(here, "supabase.mjs")], { stdio: ["ignore", supabase, supabase] }), spawn(process.execPath, [next, "start", "-p", "3987"], { cwd: root, env, stdio: ["ignore", app, app] }));
    await until(async () => (await fetch("http://localhost:3987/")).ok, "The app");
    // The first one counts whole tables, so it needs the database to itself. The others each have their own user.
    if (wanted.includes("core")) await spec("core");
    const queue = wanted.filter((name) => name !== "core" && name !== LAST && !ALONE.includes(name));
    await Promise.all(Array.from({ length: process.env.CI ? 2 : 4 }, async () => { for (let name = queue.shift(); name; name = queue.shift()) await spec(name); }));
    for (const name of wanted.filter((item) => ALONE.includes(item))) await spec(name);
    if (wanted.includes(LAST)) await spec(LAST);
  }
} catch (error) {
  failed.push("setup");
  console.error(error);
}
if (flags.has("--keep")) {
  console.log("Left running on http://localhost:3987. Stop with Ctrl+C.");
  await new Promise(() => {});
}
down();
console.log(failed.length ? `\nFAILED: ${failed.join(", ")}` : "\nALL PASS");
process.exit(failed.length ? 1 : 0);
