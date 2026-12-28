// Reminders from the server: who gets one, what is in it, once a day, and what the browser does with it.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import { createRequire } from "node:module";
import { base, browser, done, ok, sl, sql, tmp } from "../lib.mjs";
const ece = createRequire(import.meta.url)("http_ece");
const call = async (secret = "test-secret") => { const answer = await fetch(`${base}/api/push`, { headers: { authorization: `Bearer ${secret}` } }); return { status: answer.status, ...(await answer.json()) }; };
ok("closed without the secret", (await call("wrong")).status === 401);

// Stands in for a browser's push service. The real address list is lifted in this throwaway database only.
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-keyout", `${tmp}/key.pem`, "-out", `${tmp}/cert.pem`], { stdio: "ignore" });
const got = [];
const answers = { gone: 410, broken: 500 };
https.createServer({ key: fs.readFileSync(`${tmp}/key.pem`), cert: fs.readFileSync(`${tmp}/cert.pem`) }, (request, response) => {
  const parts = [];
  request.on("data", (part) => parts.push(part)).on("end", () => {
    const name = request.url.slice(1);
    got.push({ name, headers: request.headers, body: Buffer.concat(parts) });
    response.writeHead(answers[name] ?? 201).end();
  });
}).listen(3991);
sql("alter table finely.push_subscriptions drop constraint if exists push_subscriptions_endpoint_check; delete from finely.push_subscriptions; delete from auth.users where email like 'push%@x.io'");
const keys = crypto.createECDH("prime256v1");
keys.generateKeys();
const auth = crypto.randomBytes(16);
const person = (name, extra = "") => {
  const id = crypto.randomUUID();
  sql(`insert into auth.users(id,email) values('${id}','push-${name}@x.io'); ${extra.replaceAll("$U", `'${id}'`)};
   insert into finely.push_subscriptions(user_id,endpoint,p256dh,auth,days) values('${id}','https://localhost:3991/${name}','${keys.getPublicKey("base64url")}','${auth.toString("base64url")}',3)`);
  return id;
};
const loan = (day) => `insert into finely.installments(user_id,name,monthly_amount,total_installments,total_amount,start_on) values($U,'وام خودرو',1200000,3,3600000,${day})`;
person("near", loan("current_date+1"));
person("far", loan("current_date+20"));
person("gone", loan("current_date"));
person("broken", loan("current_date"));
person("ask", "insert into finely.recurring_transactions(user_id,transaction_type,amount,note,frequency,calendar_type,start_on,next_on,auto) values($U,'expense',500000,'قبض برق','monthly','jalali',current_date,current_date,false)");
const first = await call();
ok("sent to those with something due", first.sent === 2 && first.gone === 1 && first.failed === 1 && first.more === false, JSON.stringify(first));
ok("nothing for the one with nothing near", !got.some((item) => item.name === "far"));
const read = (name) => JSON.parse(ece.decrypt(got.find((item) => item.name === name).body, { version: "aes128gcm", privateKey: keys, authSecret: auth.toString("base64url") }));
ok("says what and how much", read("near").body.includes("وام خودرو") && read("near").body.includes("فردا") && read("near").body.includes("۱۲۰٬۰۰۰ تومان") && read("near").url === "/app/installments", JSON.stringify(read("near")));
ok("asks for a waiting one", read("ask").body.includes("قبض برق") && read("ask").url === "/app/recurring");
ok("a dead address is removed", sql("select count(*) from finely.push_subscriptions where endpoint like '%gone'") === "0");
delete answers.broken;
got.length = 0;
const second = await call();
ok("the same day: only the failed one again", second.sent === 1 && got.length === 1 && got[0].name === "broken", JSON.stringify(second));
sql(`insert into auth.users(id,email) select gen_random_uuid(),'push-many'||g||'@x.io' from generate_series(1,130) g;
 insert into finely.installments(user_id,name,monthly_amount,total_installments,total_amount,start_on) select id,'وام',10,1,10,current_date from auth.users where email like 'push-many%';
 insert into finely.push_subscriptions(user_id,endpoint,p256dh,auth) select id,'https://localhost:3991/'||email,'${keys.getPublicKey("base64url")}','${auth.toString("base64url")}' from auth.users where email like 'push-many%'`);
got.length = 0;
const [one, two] = await Promise.all([call(), call()]);
ok("two runs at once send each message once", one.sent + two.sent === 130 && got.length === 130 && new Set(got.map((item) => item.name)).size === 130, JSON.stringify([one, two, got.length]));

const A = await browser("push", 9551);
await A.signup("pusher@x.io");
const uid = sql("select id from auth.users where email='pusher@x.io'");
sql(loan("current_date+2").replaceAll("$U", `'${uid}'`));
await A.s("Browser.grantPermissions", { permissions: ["notifications"], origin: base });
await A.go("/app/installments");
// The real push service is on the internet, so the subscription itself is made up here.
const fake = `const sub={endpoint:'https://localhost:3991/page',toJSON:()=>({endpoint:'https://localhost:3991/page',keys:{p256dh:'${keys.getPublicKey("base64url")}',auth:'${auth.toString("base64url")}'}}),unsubscribe:async()=>{window.__sub=null;return true}};PushManager.prototype.subscribe=async()=>window.__sub=sub;PushManager.prototype.getSubscription=async()=>window.__sub??null;`;
await A.ev(fake);
await A.click("یادآور");
await A.until("document.querySelector('dialog[open]').innerText.includes('حتی وقتی سایت بسته است')");
await A.fill("از کی", "یک هفته");
await A.click("روشن کن");
await A.until("document.querySelector('dialog .chip')?.innerText==='روشن'");
ok("saved for the server", sql(`select days||'/'||endpoint from finely.push_subscriptions where user_id='${uid}'`) === "7/https://localhost:3991/page");
const notes = "return (await (await navigator.serviceWorker.getRegistration()).getNotifications()).map(n=>n.title+'|'+n.body+'|'+n.data?.url)";
ok("only the confirmation, not a second reminder from the page", (await A.ev(notes)).every((note) => !note.includes("وام")));
got.length = 0;
await call();
ok("the server reaches this browser", got.length === 1 && got[0].name === "page");
const message = JSON.stringify(read("page"));
await A.ev("for(const n of await (await navigator.serviceWorker.getRegistration()).getNotifications())n.close()");
// Chrome only delivers messages from its own push service, so the event is made inside the worker.
await A.worker(`self.dispatchEvent(new PushEvent('push',{data:${JSON.stringify(message)}}))`);
await sl(600);
const shown = await A.ev(notes);
ok("the worker shows it", shown.length === 1 && shown[0].includes("وام خودرو") && shown[0].endsWith("/app/installments"), JSON.stringify(shown));
await A.click("خاموش کن");
await sl(500);
ok("turned off on the server too", sql(`select count(*) from finely.push_subscriptions where user_id='${uid}'`) === "0");
await A.click("روشن کن");
await A.until("document.querySelector('dialog .chip')?.innerText==='روشن'");
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
await A.closed();
await A.ev("document.querySelector('.sidebar__user button').click()");
await A.until("location.pathname==='/'");
ok("signing out stops the reminders of this browser", sql(`select count(*) from finely.push_subscriptions where user_id='${uid}'`) === "0");
A.close();
done();
