import { describe, expect, it, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import path from "path";

const PRELUDE = `
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;
let db: PGlite;
const ids = { owner: "", desk: "", editor: "", newbie: "", s: "", other: "" };
const as = async (uid: string | null, sql: string, params: unknown[] = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role;"); }
};
const root = (sql: string, params: unknown[] = []) => db.query(sql, params);
const one = <T,>(r: { rows: unknown[] }) => r.rows[0] as T;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(PRELUDE);
  for (const f of ["0001_studio_core.sql", "0002_orders_payments_team.sql"]) await db.exec(fs.readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8"));
  const u = async (e: string) => one<{ id: string }>(await root("insert into auth.users(email) values ($1) returning id", [e])).id;
  ids.owner = await u("owner@x"); ids.desk = await u("desk@x"); ids.editor = await u("editor@x"); ids.newbie = await u("New@X.com");
  ids.s = one<{ id: string }>(await root("insert into studios(slug,name,plan) values ('lens','Lens','pro') returning id")).id;
  ids.other = one<{ id: string }>(await root("insert into studios(slug,name,plan) values ('other','Other','pro') returning id")).id;
  await root("insert into studio_members(studio_id,user_id,email,role) values ($1,$2,'owner@x','owner'),($1,$3,'desk@x','frontdesk'),($1,$4,'editor@x','editor')", [ids.s, ids.owner, ids.desk, ids.editor]);
});

const newOrder = async (uid: string, total = 10000, phone = "98765 43210") =>
  one<{ id: string; reference: string }>(await as(uid, "select * from public.create_order($1,'Priya',$2,'Wedding','2027-02-10','Gold',$3,'LNS')", [ids.s, phone, total]));

describe("create_order", () => {
  it("numbers orders per studio and reuses the customer by phone", async () => {
    const a = await newOrder(ids.desk); const b = await newOrder(ids.owner, 500, "+91 9876543210");
    expect(a.reference).toBe("LNS-0001"); expect(b.reference).toBe("LNS-0002");
    expect(one<{ n: number }>(await root("select count(*)::int n from customers where studio_id = $1", [ids.s])).n).toBe(1);
  });
  it("refuses editors, outsiders and bad phones", async () => {
    await expect(newOrder(ids.editor)).rejects.toThrow(/forbidden|row-level/);
    await expect(as(ids.owner, "select * from public.create_order($1,'X','123','e',null,'p',1)", [ids.other])).rejects.toThrow();
    await expect(as(ids.owner, "select * from public.create_order($1,'X','123','e',null,'p',1)", [ids.s])).rejects.toThrow(/bad_phone/);
  });
});

describe("payments", () => {
  let oid = "", ref = "";
  beforeAll(async () => { const o = await newOrder(ids.desk, 10000, "90000 00001"); oid = o.id; ref = o.reference; });

  it("lets a customer submit proof only with the right phone, then staff approve it", async () => {
    await expect(as(null, "select public.portal_submit_proof($1,$2,'9111111111',3000,'UTR123456')", [ids.s, ref])).rejects.toThrow(/not_found/);
    await expect(as(null, "select public.portal_submit_proof($1,$2,'9000000001',3000,'12')", [ids.s, ref])).rejects.toThrow(/bad_utr/);
    const pid = one<{ p: string }>(await as(null, "select public.portal_submit_proof($1,$2,'+91 90000 00001',3000,' utr123456 ') p", [ids.s, ref])).p;
    expect(one<{ status: string; utr: string }>(await root("select status, utr from payments where id=$1", [pid]))).toEqual({ status: "pending", utr: "UTR123456" });
    await expect(as(ids.editor, "select * from public.decide_payment($1,'verified')", [pid])).rejects.toThrow(/not_pending_or_forbidden/);
    const done = one<{ status: string }>(await as(ids.desk, "select * from public.decide_payment($1,'verified',2900)", [pid]));
    expect(done.status).toBe("verified");
    expect(one<{ stage: string; paid: string }>(await as(ids.owner, "select stage, paid from order_summaries where id=$1", [oid]))).toEqual({ stage: "advance", paid: "2900.00" });
    await expect(as(ids.desk, "select * from public.decide_payment($1,'rejected')", [pid])).rejects.toThrow(/not_pending/);
  });
  it("refuses a duplicate UTR and an overpayment", async () => {
    const p2 = one<{ p: string }>(await as(null, "select public.portal_submit_proof($1,$2,'9000000001',1000,'UTR123456') p", [ids.s, ref])).p;
    await expect(as(ids.desk, "select * from public.decide_payment($1,'verified')", [p2])).rejects.toThrow(/duplicate|unique/);
    const p3 = one<{ p: string }>(await as(null, "select public.portal_submit_proof($1,$2,'9000000001',9000,'UTR999999') p", [ids.s, ref])).p;
    await expect(as(ids.desk, "select * from public.decide_payment($1,'verified')", [p3])).rejects.toThrow(/overpaid/);
    expect(one<{ status: string }>(await root("select status from payments where id=$1", [p3])).status).toBe("pending");
  });
  it("hides order summaries from outsiders", async () => {
    expect(one<{ n: number }>(await as(null, "select count(*)::int n from order_summaries")).n).toBe(0);
    expect(one<{ n: number }>(await as(ids.editor, "select count(*)::int n from order_summaries")).n).toBeGreaterThan(0);
  });
});

describe("stages", () => {
  it("moves one step forward, any step back, never skips, and stamps delivery", async () => {
    const o = await newOrder(ids.desk, 100, "91111 11111");
    const go = (uid: string, st: string) => as(uid, "select * from public.set_stage($1,$2)", [o.id, st]);
    expect(one<{ stage: string }>(await go(ids.desk, "quote")).stage).toBe("quote");
    await expect(go(ids.desk, "shoot")).rejects.toThrow(/skipped_stage/);
    await expect(go(ids.desk, "nonsense")).rejects.toThrow(/bad_stage/);
    await expect(go(ids.editor, "advance")).rejects.toThrow(/forbidden/);
    for (const s of ["advance", "shoot", "album", "delivered"]) await go(ids.desk, s);
    expect(one<{ d: string | null }>(await root("select delivered_at::text d from orders where id=$1", [o.id])).d).not.toBeNull();
    expect(one<{ delivered_at: string | null }>(await go(ids.desk, "album")).delivered_at).toBeNull();
  });
});

describe("team", () => {
  it("lets an owner invite, and the invited person claim after signing in", async () => {
    await expect(as(ids.desk, "insert into studio_invites(studio_id,email,role) values ($1,'new@x.com','editor')", [ids.s])).rejects.toThrow();
    await as(ids.owner, "insert into studio_invites(studio_id,email,role) values ($1,'new@x.com','frontdesk')", [ids.s]);
    expect(one<{ n: number }>(await as(ids.newbie, "select public.claim_invites() n")).n).toBe(1);
    expect(one<{ role: string }>(await root("select role from studio_members where user_id=$1", [ids.newbie])).role).toBe("frontdesk");
    expect(one<{ n: number }>(await as(ids.newbie, "select public.claim_invites() n")).n).toBe(0);
    expect(one<{ n: number }>(await as(ids.newbie, "select count(*)::int n from studio_invites")).n).toBe(0);
  });
  it("reports usage", async () => {
    const u = one<{ u: { ordersThisMonth: number; adminLogins: number } }>(await as(ids.owner, "select public.studio_usage($1) u", [ids.s])).u;
    expect(u.adminLogins).toBe(4); expect(u.ordersThisMonth).toBeGreaterThanOrEqual(3);
  });
});

describe("seed template", () => {
  it("creates a studio with an owner invite that a new sign-in can claim", async () => {
    const seed = fs.readFileSync(path.resolve(__dirname, "../../supabase/seed-studio.sql"), "utf8");
    await db.exec(seed);
    const row = one<{ id: string; plan: string }>(await root("select id, plan from public.studios where slug = 'your-studio-slug'"));
    expect(row.plan).toBe("trial");
    const uid = one<{ id: string }>(await root("insert into auth.users (email) values ('owner@example.com') returning id")).id;
    await as(uid, "select public.claim_invites()");
    const role = one<{ role: string }>(await root("select role from public.studio_members where studio_id = $1 and user_id = $2", [row.id, uid]));
    expect(role.role).toBe("owner");
  });
});
