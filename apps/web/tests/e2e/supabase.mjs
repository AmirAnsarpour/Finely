// Stands in for Supabase: a few auth endpoints, and a pass-through to a real PostgREST.
// Never put this on a network: it hands a session to anyone who asks for an account.
import http from "node:http";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
const jwk = JSON.parse(fs.readFileSync(new URL("./out/jwk.json", import.meta.url), "utf8"));
const publicKey = { ...jwk, d: undefined };
const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sql = (q) =>
  new Promise((res, rej) => {
    const c = execFile("docker", ["exec", "-i", "finely-test-db", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], (e, o) => (e ? rej(e) : res(o.trim())));
    c.stdin.end(q);
  });
const esc = (v) => `'${String(v).replaceAll("'", "''")}'`;
const sign = (u, s) => {
  const h = b({ alg: "ES256", kid: jwk.kid, typ: "JWT" }) + "." + b({ sub: u, session_id: s, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
  return h + "." + crypto.sign("sha256", Buffer.from(h), { key: jwk, format: "jwk", dsaEncoding: "ieee-p1363" }).toString("base64url");
};
const user = async (id) => {
  const [email, meta] = (await sql(`select email||'|'||meta from auth.users where id=${esc(id)}`)).split("|");
  return { id, email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: JSON.parse(meta), identities: [] };
};
const session = async (id) => {
  const s = (await sql(`insert into auth.sessions(user_id) values(${esc(id)}) returning id`)).split("\n")[0];
  return { access_token: sign(id, s), refresh_token: s, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: await user(id) };
};
// Set by the tests: who gets "overloaded" for an answer, what each person asked for, whether prices come, and the alerts that were sent.
const busy = new Set();
const asked = [];
const alerts = [];
let prices = true;
http
  .createServer(async (q, r) => {
    const u = new URL(q.url, "http://x");
    const cors = {
      "access-control-allow-origin": q.headers.origin || "*",
      "access-control-allow-headers": q.headers["access-control-request-headers"] || "*",
      "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD",
      "access-control-expose-headers": "content-range",
    };
    if (q.method === "OPTIONS") {
      r.writeHead(204, cors);
      return r.end();
    }
    const chunks = [];
    for await (const c of q) chunks.push(c);
    const body = Buffer.concat(chunks);
    const send = (c, o) => {
      r.writeHead(c, { ...cors, "content-type": "application/json" });
      r.end(JSON.stringify(o));
    };
    try {
      const who = (() => {
        try {
          return JSON.parse(Buffer.from((q.headers.authorization || "").split(".")[1], "base64url")).sub;
        } catch {}
      })();
      if (u.pathname === "/__busy") {
        busy[u.searchParams.get("on") ? "add" : "delete"](u.searchParams.get("user"));
        return send(200, {});
      }
      if (u.pathname === "/__asked") return send(200, asked.filter((item) => item.who === u.searchParams.get("user")));
      if (u.pathname === "/__alert") {
        alerts.push(JSON.parse(body).text);
        return send(200, {});
      }
      if (u.pathname === "/__alerts") return send(200, alerts);
      if (u.pathname === "/__prices") {
        if (u.searchParams.has("on")) prices = u.searchParams.get("on") === "1";
        return prices ? send(200, { status: "ok", stats: { "usdt-rls": { latest: "1000000" }, "xaut-rls": { latest: "4000000000" } } }) : send(503, {});
      }
      if (u.pathname.endsWith("/.well-known/jwks.json")) return send(200, { keys: [publicKey] });
      asked.push({ who, method: q.method, path: u.pathname });
      if (busy.has(who)) return send(503, {});
      if (u.pathname.startsWith("/rest/v1")) {
        const h = { ...q.headers };
        delete h.host;
        delete h.origin;
        delete h.connection;
        const f = await fetch("http://127.0.0.1:3989" + q.url.slice(8), { method: q.method, headers: h, body: body.length ? body : undefined });
        const t = Buffer.from(await f.arrayBuffer());
        const o = { ...cors };
        for (const k of ["content-type", "content-range"]) if (f.headers.get(k)) o[k] = f.headers.get(k);
        if (f.status >= 400 && f.status !== 404) console.log("REST", q.method, q.url.slice(0, 150), f.status, t.toString().slice(0, 250));
        r.writeHead(f.status, o);
        return r.end(t);
      }
      const j = body.length ? JSON.parse(body) : {};
      const claims = () => JSON.parse(Buffer.from((q.headers.authorization || "").split(".")[1] || "e30", "base64url"));
      if (u.pathname.endsWith("/token")) {
        const id = await sql(`select id from auth.users where email=${esc(j.email)} and password=${esc(j.password)}`);
        return id ? send(200, await session(id)) : send(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
      }
      if (u.pathname.endsWith("/signup")) {
        console.log("SIGNUP", j.email);
        if (await sql(`select 1 from auth.users where email=${esc(j.email)}`)) return send(422, { code: "user_already_exists", error_code: "user_already_exists", msg: "User already registered" });
        const id = crypto.randomUUID();
        await sql(`insert into auth.users(id,email,password) values(${esc(id)},${esc(j.email)},${esc(j.password)})`);
        return send(200, await session(id));
      }
      if (u.pathname.endsWith("/recover")) {
        console.log("RECOVER", u.searchParams.get("redirect_to"));
        return send(200, {});
      }
      if (u.pathname.endsWith("/user")) {
        const c = claims();
        if (!(await sql(`select 1 from auth.sessions where id=${esc(c.session_id)}`)))
          return send(403, { code: "session_not_found", error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" });
        if (q.method === "PUT" && j.password) await sql(`update auth.users set password=${esc(j.password)} where id=${esc(c.sub)}`);
        return send(200, await user(c.sub));
      }
      if (u.pathname.endsWith("/logout")) {
        const c = claims();
        await sql(`delete from auth.sessions where user_id=${esc(c.sub)} and id ${u.searchParams.get("scope") === "others" ? "<>" : "="} ${esc(c.session_id)}`);
        return send(200, {});
      }
      send(404, {});
    } catch (e) {
      console.log("ERR", String(e).slice(0, 300));
      send(500, { msg: "x" });
    }
  })
  .listen(3988, "127.0.0.1");
