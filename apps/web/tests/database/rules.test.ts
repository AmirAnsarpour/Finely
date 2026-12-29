import { beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { summarize, type Transaction } from "@/lib/finance";

// Talks to the container that tests/e2e/run.mjs starts.
function psql(input: string) {
  const result = Bun.spawnSync(["docker", "exec", "-i", "finely-test-db", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], { stdin: Buffer.from(input) });
  if (result.exitCode) throw Error(result.stderr.toString()); return result.stdout.toString().trim();
}
const text = (value: unknown) => `'${String(value).replaceAll("'", "''")}'`;
type User = { id: string; session: string };
/** Runs statements as one signed-in user, the way the API does: under their role and with their token. */
const as = (user: User, statements: string) => psql(`begin; set local role authenticated; set local request.jwt.claims = ${text(JSON.stringify({ sub: user.id, session_id: user.session, role: "authenticated" }))}; ${statements}; commit;`);
const refused = (user: User, statements: string) => { try { as(user, statements); return ""; } catch (error) { return String(error); } };
const person = (name: string): User => { const user = { id: randomUUID(), session: randomUUID() }; psql(`insert into auth.users(id, email) values ('${user.id}', '${user.id}@x.io'); insert into auth.sessions(id, user_id) values ('${user.session}', '${user.id}'); insert into finely.profiles(id, display_name) values ('${user.id}', ${text(name)}) on conflict (id) do update set display_name = excluded.display_name;`); return user; };
const json = (user: User, call: string) => JSON.parse(as(user, `select ${call}`));

let ali: User; let sara: User; let reza: User;
beforeAll(() => { ali = person("علی"); sara = person("سارا"); reza = person("رضا"); });

test("every table is closed by default and every definer function pins its search path", () => {
  expect(psql("select string_agg(c.relname, ',') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'finely' and c.relkind = 'r' and not c.relrowsecurity")).toBe("");
  expect(psql("select string_agg(p.proname, ',') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'finely' and p.prosecdef and not coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'")).toBe("");
  expect(psql("select string_agg(p.proname, ',') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'finely' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')")).toBe("");
});

test("people and their entries are only visible to their owner", () => {
  const id = as(ali, `insert into finely.people(user_id, name) values ('${ali.id}', 'حسن') returning id`); as(ali, `insert into finely.person_entries(user_id, person_id, direction, amount) values ('${ali.id}', '${id}', 'gave', 100)`);
  expect(as(sara, "select count(*) from finely.people")).toBe("0"); expect(as(sara, "select count(*) from finely.person_entries")).toBe("0");
  expect(refused(sara, `insert into finely.people(user_id, name) values ('${ali.id}', 'x')`)).toContain("row-level security");
  expect(as(sara, `delete from finely.people where id = '${id}' returning id`)).toBe("");
});

test("the database adds up exactly what the browser would", () => {
  const user = person("جمع"); const [a, b, old] = [randomUUID(), randomUUID(), randomUUID()]; const [food, pay] = [randomUUID(), randomUUID()];
  psql(`insert into finely.accounts(id, user_id, name, archived_at) values ('${a}', '${user.id}', 'a', null), ('${b}', '${user.id}', 'b', null), ('${old}', '${user.id}', 'old', now());
    insert into finely.categories(id, user_id, name, category_type) values ('${food}', '${user.id}', 'خوراک', 'expense'), ('${pay}', '${user.id}', 'حقوق', 'income');
    insert into finely.transactions(user_id, transaction_type, amount, occurred_on, account_id, to_account_id, category_id, note, tags)
    select '${user.id}', kind, 1000 + g * 37 % 5000, date '2025-01-01' + g % 700, case when kind = 'transfer' then '${a}'::uuid else (array['${a}', '${b}', '${old}', null]::uuid[])[1 + g % 4] end, case when kind = 'transfer' then (array['${b}', '${old}']::uuid[])[1 + g % 2] end, case kind when 'expense' then case when g % 7 = 0 then null else '${food}'::uuid end when 'income' then '${pay}'::uuid end, case when g % 5 = 0 then 'نان' || g else '' end, case when g % 3 = 0 then array['سفر', 'کار'] when g % 11 = 0 then array['سفر'] else '{}' end
    from (select g, (array['expense', 'expense', 'income', 'transfer'])[1 + (g / 3) % 4] as kind from generate_series(1, 1500) g) rows;`);
  const rows = JSON.parse(psql(`select jsonb_agg(to_jsonb(t)) from finely.transactions t where user_id = '${user.id}'`)) as Transaction[]; expect(rows).toHaveLength(1500);
  const browser = summarize(rows, [{ id: a, archived_at: null }, { id: b, archived_at: null }, { id: old, archived_at: "2026-01-01" }]); const starts = Array.from({ length: 30 }, (_, index) => new Date(Date.UTC(2024, 11 + index, 1)).toISOString().slice(0, 10));
  const database = json(user, `finely.finely_summary(array[${starts.map((day) => `'${day}'`)}]::date[])`) as ReturnType<typeof summarize>;
  const month = (date: string) => date.slice(0, 7); const add = <T,>(list: T[], key: (item: T) => string, value: (item: T) => number) => { const sums: Record<string, number> = {}; for (const item of list) sums[key(item)] = (sums[key(item)] ?? 0) + Number(value(item)); return Object.fromEntries(Object.entries(sums).filter(([, sum]) => sum).sort(([x], [y]) => x < y ? -1 : 1)); };
  for (const field of ["delta", "income", "expense", "count", "inflows"] as const) expect(add(database.accounts, (item) => String(item.id), (item) => item[field])).toEqual(add(browser.accounts, (item) => String(item.id), (item) => item[field]));
  for (const field of ["amount", "count"] as const) expect(add(database.months, (item) => `${month(item.date)}/${item.transaction_type}/${item.category_id}`, (item) => item[field])).toEqual(add(browser.months, (item) => `${month(item.date)}/${item.transaction_type}/${item.category_id}`, (item) => item[field]));
  expect(add(database.cash, (item) => month(item.date), (item) => item.delta)).toEqual(add(browser.cash, (item) => month(item.date), (item) => item.delta));
  for (const field of ["count", "income", "expense"] as const) expect(add(database.tags, (item) => item.tag, (item) => item[field])).toEqual(add(browser.tags, (item) => item.tag, (item) => item[field]));
  // An entry with a person moves the account, but is neither income nor expense.
  const someone = as(user, `insert into finely.people(user_id, name) values ('${user.id}', 'x') returning id`); as(user, `insert into finely.person_entries(user_id, person_id, direction, amount, account_id) values ('${user.id}', '${someone}', 'gave', 777, '${a}')`);
  const after = json(user, `finely.finely_summary(array['2025-01-01']::date[])`) as ReturnType<typeof summarize>; const of = (summary: typeof after) => summary.accounts.find((item) => item.id === a)!;
  expect(Number(of(after).delta) - Number(of(database).delta)).toBe(-777); expect(of(after).expense).toBe(of(database).expense);
  expect(json(sara, "finely.finely_summary(array['2025-01-01']::date[])").accounts).toEqual([]);
});

test("filtered totals match the filter", () => {
  const wanted = (where: string) => psql(`select coalesce(sum(amount) filter (where transaction_type = 'income'), 0) || '|' || coalesce(sum(amount) filter (where transaction_type = 'expense'), 0) from finely.transactions where user_id = '${user.id}' and ${where}`); const user = { id: psql("select user_id from finely.transactions group by 1 having count(*) = 1500"), session: "" };
  user.session = psql(`select id from auth.sessions where user_id = '${user.id}'`); const got = (args: string) => as(user, `select income || '|' || expense from finely.finely_filtered_totals(${args})`);
  expect(got("p_type => 'expense'")).toBe(wanted("transaction_type = 'expense'")); expect(got("p_tag => 'کار', p_from => '2025-06-01', p_to => '2025-12-31'")).toBe(wanted("'کار' = any(tags) and occurred_on between '2025-06-01' and '2025-12-31'"));
  expect(got("p_term => '%نان1%'")).toBe(wanted("note ilike '%نان1%'"));
});

test("a shared space opens only to its members", () => {
  const space = as(ali, "select finely.finely_create_space('سفر', '#257de0', 1000)"); const code = as(ali, `select finely.finely_invite_to_space('${space}')`); const see = "select count(*) from finely.spaces";
  expect(as(sara, see)).toBe("0"); expect(json(sara, `finely.finely_preview_invite('${code}')`)).toMatchObject({ id: space, name: "سفر", members: 1, joined: false }); expect(as(sara, see)).toBe("0"); expect(as(sara, "select finely.finely_preview_invite('nope')")).toBe("");
  expect(refused(sara, `insert into finely.space_members(space_id, user_id, name) values ('${space}', '${sara.id}', 'x')`)).toContain("permission denied"); expect(refused(sara, "select * from finely.space_invites")).toContain("permission denied");
  expect(as(sara, `select finely.finely_join_space('${code}')`)).toBe(space); expect(as(sara, see)).toBe("1"); expect(as(sara, `select finely.finely_join_space('${code}')`)).toBe(space); expect(as(reza, see)).toBe("0");
  expect(refused(sara, `select finely.finely_invite_to_space('${space}')`)).toContain("not the owner"); expect(as(sara, `update finely.spaces set name = 'x' where id = '${space}' returning id`)).toBe("");

  const members = () => json(ali, "finely.finely_spaces('2000-01-01', '2100-01-01')").find((item: { id: string }) => item.id === space); const id = (name: string) => members().members.find((item: { name: string }) => item.name === name).id as string; const [a, s] = [id("علی"), id("سارا")];
  const spend = (user: User, by: string, split: string[], amount: number, kind = "expense") => as(user, `insert into finely.space_expenses(space_id, kind, paid_by, split, amount) values ('${space}', '${kind}', '${by}', array[${split.map((item) => `'${item}'`)}]::uuid[], ${amount}) returning id`);
  const mine = spend(ali, a, [a, s], 101); const hers = spend(sara, s, [a], 30); const nets = () => members().members.map((item: { net: number }) => item.net); expect(nets()).toEqual([20, -20]); expect(members().spent).toBe(131);
  spend(sara, s, [a], 20, "settlement"); expect(nets()).toEqual([0, 0]); expect(members().spent).toBe(131);
  // Whoever wrote an entry, or the owner, may change it. Nobody writes for another space or under another name.
  expect(as(sara, `update finely.space_expenses set amount = 1 where id = '${mine}' returning id`)).toBe(""); expect(as(sara, `delete from finely.space_expenses where id = '${mine}' returning id`)).toBe(""); expect(as(ali, `update finely.space_expenses set amount = 31 where id = '${hers}' returning id`)).toBe(hers);
  expect(as(sara, `select created_by from finely.space_expenses where id = '${hers}'`)).toBe(s); expect(refused(sara, `update finely.space_expenses set created_by = '${a}' where id = '${hers}'`)).toContain("permission denied");
  const other = as(reza, "select finely.finely_create_space('خانه', '#257de0')"); expect(refused(reza, `insert into finely.space_expenses(space_id, paid_by, split, amount) values ('${other}', '${s}', array['${s}']::uuid[], 5)`)).toContain("members of another space"); expect(refused(reza, `insert into finely.space_expenses(space_id, paid_by, split, amount) values ('${space}', '${a}', array['${a}']::uuid[], 5)`)).toContain("row-level security");
  expect(refused(reza, `select finely.finely_end_membership('${s}')`)).toContain("not allowed");

  // Removing someone also ends the open link; the owner leaving hands the space on; the last one out closes it.
  as(ali, `select finely.finely_end_membership('${s}')`); expect(as(sara, see)).toBe("0"); expect(refused(sara, `select finely.finely_join_space('${code}')`)).toContain("invite is over"); expect(members().members).toHaveLength(2);
  const again = as(ali, `select finely.finely_invite_to_space('${space}')`); as(sara, `select finely.finely_join_space('${again}')`); expect(id("سارا")).toBe(s);
  as(ali, `select finely.finely_end_membership('${a}')`); expect(as(ali, see)).toBe("0"); expect(psql(`select owner from finely.space_members where id = '${s}'`)).toBe("t"); as(sara, `select finely.finely_end_membership('${s}')`); expect(psql(`select count(*) from finely.spaces where id = '${space}'`)).toBe("0");
});

test("an invite ends after its week", () => {
  const space = as(ali, "select finely.finely_create_space('کهنه', '#257de0')"); const code = as(ali, `select finely.finely_invite_to_space('${space}')`); psql(`update finely.space_invites set expires_at = now() - interval '1 second' where space_id = '${space}'`);
  expect(as(sara, `select finely.finely_preview_invite('${code}')`)).toBe(""); expect(refused(sara, `select finely.finely_join_space('${code}')`)).toContain("invite is over");
});

test("deleting a login leaves the shared history readable", () => {
  const gone = person("رفتنی"); const space = as(gone, "select finely.finely_create_space('مشترک', '#257de0')"); as(sara, `select finely.finely_join_space('${as(gone, `select finely.finely_invite_to_space('${space}')`)}')`);
  psql(`delete from auth.users where id = '${gone.id}'`); const [left, stays] = json(sara, "finely.finely_spaces('2000-01-01', '2100-01-01')").find((item: { id: string }) => item.id === space).members; expect(left).toMatchObject({ name: "رفتنی", left: true, owner: false }); expect(stays).toMatchObject({ me: true, owner: true });
});

test("a push address belongs to one person and to a real push service", () => {
  const save = (address: string) => `select finely.finely_save_push('${address}', '${"k".repeat(87)}', '${"a".repeat(22)}', 3::smallint)`; const address = "https://fcm.googleapis.com/fcm/send/one";
  as(ali, save(address)); expect(as(sara, "select count(*) from finely.push_subscriptions")).toBe("0"); as(sara, save(address)); expect(as(ali, "select count(*) from finely.push_subscriptions")).toBe("0"); expect(as(sara, "select count(*) from finely.push_subscriptions")).toBe("1");
  for (const bad of ["http://fcm.googleapis.com/x", "https://evil.example/fcm.googleapis.com/", "https://fcm.googleapis.com.evil.example/x", "https://169.254.169.254/"]) expect(refused(ali, save(bad))).toContain("violates check constraint");
});

test("a revoked device sees nothing", () => {
  const user = person("قطع"); as(user, `insert into finely.people(user_id, name) values ('${user.id}', 'x')`); psql(`delete from auth.sessions where id = '${user.session}'`);
  expect(as(user, "select count(*) from finely.people")).toBe("0"); expect(refused(user, "select finely.finely_create_space('x', '#257de0')")).toContain("no session");
});

test("one request answers with everything, for its owner only", () => {
  const user = person("شروع"); as(user, `insert into finely.user_settings(user_id, reserve) values ('${user.id}', 70)`); const bank = as(user, `insert into finely.accounts(user_id, name, opening_balance) values ('${user.id}', 'بانک', 500) returning id`);
  as(user, `insert into finely.transactions(user_id, transaction_type, amount, occurred_on, account_id) select '${user.id}', 'expense', 1, date '2026-01-01' + g, '${bank}' from generate_series(1, 40) g`); const goal = as(user, `insert into finely.goals(user_id, name, target_amount) values ('${user.id}', 'سفر', 9) returning id`); as(user, `insert into finely.goal_contributions(user_id, goal_id, amount) values ('${user.id}', '${goal}', 4)`);
  const all = json(user, "finely.finely_start(array['2026-01-01']::date[], '2026-02-01')"); expect(all).toMatchObject({ name: "شروع", settings: { reserve: 70 }, budgets: [], people: [] }); expect(all.rows).toHaveLength(10); expect(all.latest).toHaveLength(7); expect(all.latest[0].occurred_on).toBe("2026-02-10"); expect(all.goals[0].goal_contributions[0].amount).toBe(4); expect(all.summary).toEqual(json(user, "finely.finely_summary(array['2026-01-01']::date[])"));
  const other = json(sara, "finely.finely_start(array['2026-01-01']::date[], '2000-01-01')"); expect(JSON.stringify(other)).not.toContain(bank); expect(other.rows).toEqual([]);
});

test("a heartbeat keeps a device, and ends for one that was signed out", () => {
  const user = person("تپش"); const device = randomUUID(); const beat = `select finely.finely_heartbeat('${device}', 'x')`; expect(as(user, beat)).toBe("t"); expect(as(user, beat)).toBe("t"); expect(as(user, "select count(*) from finely.user_sessions")).toBe("1");
  as(user, `insert into finely.revoked_device_sessions(user_id, device_id) values ('${user.id}', '${randomUUID()}')`); expect(as(user, beat)).toBe("t"); as(user, `insert into finely.revoked_device_sessions(user_id, device_id) values ('${user.id}', '${device}')`); expect(as(user, beat)).toBe("f");
});

test("one person cannot fill the database or hammer it", () => {
  const user = person("زیاد"); const add = (count: number) => `insert into finely.people(user_id, name) select '${user.id}', 'n' || gen_random_uuid() from generate_series(1, ${count})`;
  as(user, add(1000)); expect(refused(user, add(1))).toContain("too many rows"); expect(as(user, "select count(*) from finely.people")).toBe("1000"); as(sara, `insert into finely.people(user_id, name) values ('${sara.id}', 'آزاد')`);
  expect(refused(user, `do $x$ begin for i in 1..700 loop update finely.profiles set display_name = 'x'; end loop; end $x$`)).toContain("too many writes"); as(user, "update finely.profiles set display_name = 'y'");
  expect(refused(user, `insert into finely.transactions(user_id, transaction_type, amount, tags) select '${user.id}', 'expense', 1, array_agg('t' || g) from generate_series(1, 60) g`)).toContain("tags_size");
  // Rows that go with their parent are one act, however many there are.
  as(user, `insert into finely.person_entries(user_id, person_id, direction, amount) select '${user.id}', id, 'gave', 1 from finely.people`); expect(as(user, "with gone as (delete from finely.people returning 1) select count(*) from gone")).toBe("1000");
});

const server = (statements: string) => psql(`begin; set local role service_role; ${statements}; commit;`);
test("only the server reaches the counters, errors and health", () => {
  for (const call of ["select finely.finely_health()", "select finely.finely_take('x', 1, 1)", "select finely.finely_log_error('x', 'browser', 'x', 'x', 'x')", "select * from finely.error_log", "select * from finely.last_prices", "select * from finely.write_usage", "select * from finely.rate_limits"]) expect(refused(ali, call)).toContain("permission denied");
  expect(server("select string_agg(finely.finely_take('k', 3, 60)::text, ',') from generate_series(1, 5)")).toBe("true,true,true,false,false"); psql("update finely.rate_limits set until = now() - interval '1 second'"); expect(server("select finely.finely_take('k', 3, 60)")).toBe("t");
});
test("an error is told once, a bad connection only when many have it", () => {
  const log = (print: string, code: string) => server(`select finely.finely_log_error('${print}', 'browser', '${code}', 'm', '/app')`); expect(log("a", "23514")).toBe("t"); expect(log("a", "23514")).toBe("f"); expect(psql("select count from finely.error_log where fingerprint = 'a'")).toBe("2");
  const told = Array.from({ length: 22 }, () => log("net", "NETWORK")); expect(told.indexOf("t")).toBe(19); expect(told.filter((item) => item === "t")).toHaveLength(1);
  psql("insert into finely.error_log(fingerprint, source, code, message, path) select 'f' || g, 'browser', 'x', 'x', 'x' from generate_series(1, 600) g"); log("one more", "x"); expect(psql("select count(*) from finely.error_log where fingerprint = 'one more'")).toBe("0"); psql("delete from finely.error_log");
  server("select finely.finely_log_speed(400, false); select finely.finely_log_speed(5000, true)"); const health = JSON.parse(server("select finely.finely_health()")); expect(health.speed[0]).toMatchObject({ count: 2, under_500: 1, busy: 1 }); expect(health.connections.most).toBeGreaterThan(0); expect(health.users.all).toBeGreaterThan(0);
});

test("deleting an account takes everything of one person and nothing of another", () => {
  const user = person("پاک"); const space = as(user, "select finely.finely_create_space('خانه', '#257de0')"); as(ali, `select finely.finely_join_space('${as(user, `select finely.finely_invite_to_space('${space}')`)}')`); as(user, `insert into finely.people(user_id, name) values ('${user.id}', 'x')`); const before = psql(`select count(*) from finely.people where user_id <> '${user.id}'`);
  psql(`update auth.sessions set created_at = now() - interval '1 day' where id = '${user.session}'`); expect(refused(user, "select finely.finely_delete_account()")).toContain("sign in again"); psql(`update auth.sessions set created_at = now() where id = '${user.session}'`);
  // Another app of the same project knows this login: only Finely's part goes.
  psql(`create table public.other_app(id int, owner uuid references auth.users(id)); insert into public.other_app values (1, '${user.id}')`); expect(as(user, "select finely.finely_delete_account()")).toBe("f"); expect(psql(`select count(*) from auth.users where id = '${user.id}'`)).toBe("1"); expect(psql(`select (select count(*) from finely.people where user_id = '${user.id}') + (select count(*) from finely.profiles where id = '${user.id}') + (select count(*) from finely.space_members where user_id = '${user.id}')`)).toBe("0");
  psql("drop table public.other_app"); expect(as(user, "select finely.finely_delete_account()")).toBe("t"); expect(psql(`select count(*) from auth.users where id = '${user.id}'`)).toBe("0"); expect(psql(`select count(*) from finely.people`)).toBe(before);
  const left = json(ali, "finely.finely_spaces('2000-01-01', '2100-01-01')").find((item: { id: string }) => item.id === space); expect(left.members.find((item: { me: boolean }) => item.me).owner).toBe(true);
});

test("a category goes one level deep, under its own kind and its own owner", () => {
  const user = person("دسته"); const add = (who: User, name: string, kind = "expense", parent = "null") => `insert into finely.categories(user_id, name, category_type, parent_id) values ('${who.id}', '${name}', '${kind}', ${parent}) returning id`;
  const food = as(user, add(user, "خوراک")); const cafe = as(user, add(user, "کافه", "expense", `'${food}'`)); const foreign = as(sara, add(sara, "مال سارا")); const other = as(user, add(user, "دیگر"));
  for (const wrong of [add(user, "x", "expense", `'${cafe}'`), add(user, "x", "income", `'${food}'`), add(user, "x", "expense", `'${foreign}'`), `update finely.categories set parent_id = '${other}' where id = '${food}'`, `update finely.categories set parent_id = id where id = '${other}'`]) expect(refused(user, wrong)).toContain("wrong parent category");
  as(user, `insert into finely.transactions(user_id, transaction_type, amount, category_id) values ('${user.id}', 'expense', 7, '${cafe}'), ('${user.id}', 'expense', 2, '${food}'), ('${user.id}', 'expense', 1, '${other}')`); const total = (id: string) => as(user, `select expense from finely.finely_filtered_totals(p_category => '${id}')`); expect([total(food), total(cafe), total(other)]).toEqual(["9", "7", "1"]);
  // Removing the main one leaves the other as a category of its own.
  as(user, `delete from finely.categories where id = '${food}'`); expect(as(user, `select parent_id is null from finely.categories where id = '${cafe}'`)).toBe("t");
});

test("cheques belong to one person and come with the shared answer", () => {
  const add = (more = "'open', null") => `insert into finely.cheques(user_id, direction, amount, due_on, status, settled_on) values ('${ali.id}', 'paid', 100, '2027-01-01', ${more}) returning id`; const id = as(ali, add());
  expect(as(sara, "select count(*) from finely.cheques")).toBe("0"); expect(refused(sara, add())).toContain("row-level security"); expect(refused(ali, add("'cleared', null"))).toContain("check constraint"); expect(refused(ali, add("'open', current_date"))).toContain("check constraint");
  expect(json(ali, "finely.finely_start(array['2026-01-01']::date[], '2026-02-01')").cheques).toMatchObject([{ id, amount: 100, status: "open" }]); as(ali, `update finely.cheques set status = 'cleared', settled_on = current_date - 500 where id = '${id}'`); expect(json(ali, "finely.finely_start(array['2026-01-01']::date[], '2026-02-01')").cheques).toEqual([]);
  expect(server("select count(*) from finely.cheques")).toBe("1");
});

test("a phone can only add to the inbox of the one who gave it the key", () => {
  const user = person("پیامک"); const key = as(user, "select finely.finely_new_inbox_key()"); expect(key).toMatch(/^[0-9a-f]{64}$/); expect(psql(`select count(*) from finely.inbox_keys where hash = '${key}'`)).toBe("0"); expect(refused(user, "select hash from finely.inbox_keys")).toContain("permission denied");
  const send = (with_key: string, id: string, amount = 5) => `select finely.finely_receive('${with_key}', '${id}', 'expense', ${amount}, '2026-12-26', '1234', 900)`; const id = randomUUID(); expect(refused(user, send(key, id))).toContain("permission denied");
  expect(server(send(key, id))).toBe("t"); expect(server(send(key, id, 6))).toBe("t"); expect(server(send("0".repeat(64), randomUUID()))).toBe("f"); expect(server(`select finely.finely_receive('${key}', null, null, null, null, null, null)`)).toBe("t");
  const waiting = () => json(user, "finely.finely_start(array['2026-01-01']::date[], '2026-02-01')").inbox; expect(waiting()).toEqual([{ id, transaction_type: "expense", amount: 5, occurred_on: "2026-12-26", account: "1234", balance: 900 }]); expect(as(sara, "select count(*) from finely.inbox")).toBe("0");
  // Only "done" may be changed, and a message that comes again stays done.
  expect(refused(user, "update finely.inbox set amount = 1")).toContain("permission denied"); expect(refused(user, `insert into finely.inbox(id, user_id, transaction_type, amount, occurred_on) values (gen_random_uuid(), '${user.id}', 'expense', 1, '2026-12-26')`)).toContain("permission denied");
  as(user, `update finely.inbox set settled_at = now() where id = '${id}'`); server(send(key, id)); expect(waiting()).toEqual([]);
  server(`select count(finely.finely_receive('${key}', gen_random_uuid(), 'expense', g, '2026-12-26', null, null)) from generate_series(1, 320) g`); expect(Number(as(user, "select count(*) from finely.inbox"))).toBeLessThanOrEqual(301);
  const fresh = as(user, "select finely.finely_new_inbox_key()"); expect(server(send(key, randomUUID()))).toBe("f"); as(user, `delete from finely.inbox_keys where user_id = '${user.id}'`); expect(server(send(fresh, randomUUID()))).toBe("f");
});

test("only the server reaches the AI connection and its counts", () => {
  psql("insert into finely.ai_settings(provider, model, secret) values ('custom', 'm', 'sealed')");
  for (const call of ["select * from finely.ai_settings", "select secret from finely.ai_settings", "update finely.ai_settings set per_person = 9999", "insert into finely.ai_settings(provider, model) values ('custom', 'x')", "delete from finely.ai_settings", "select * from finely.ai_usage", "delete from finely.ai_usage", `select finely.finely_ai_log('${sara.id}', 'x', 1, 1)`, "select finely.finely_ai_report()"]) expect(refused(sara, call)).toContain("permission denied");
  expect(server("select secret from finely.ai_settings")).toBe("sealed"); expect(() => server("insert into finely.ai_settings(id, provider, model) values (false, 'custom', 'x')")).toThrow("check constraint"); expect(JSON.stringify(json(sara, "finely.finely_start(array['2026-01-01']::date[], '2026-02-01')"))).not.toContain("sealed");
  server(`select finely.finely_ai_log('${sara.id}', 'guess', 3, 4); select finely.finely_ai_log('${sara.id}', 'guess', 3, 4); select finely.finely_ai_log('${ali.id}', 'guess', 1, 1)`);
  expect(JSON.parse(server("select finely.finely_ai_report()"))).toEqual([{ task: "guess", count: 3, people: 2, input: 7, output: 9 }]); psql("delete from finely.ai_settings; delete from finely.ai_usage");
});

test("a reserve with a day, the chosen tab and the AI switch come with the shared answer", () => {
  const user = person("انتخاب"); as(user, `insert into finely.user_settings(user_id, reserve, reserve_until, quick_tab, ai) values ('${user.id}', 9, '2027-01-20', 'cheques', false)`);
  expect(json(user, "finely.finely_start(array['2026-01-01']::date[], '2026-02-01')").settings).toMatchObject({ reserve: 9, reserve_until: "2027-01-20", quick_tab: "cheques", ai: false }); expect(refused(user, "update finely.user_settings set quick_tab = '../x'")).toContain("check constraint");
});
