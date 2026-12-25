import { describe, expect, it, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import path from "path";

// Stand-ins for the parts of Supabase the schema relies on (auth.users, roles).
const PRELUDE = `
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  -- Supabase hands table-wide privileges to these roles on every new table; do the same so the migration's own revokes are tested.
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

let db: PGlite;
const ids = { alice: "", bob: "", cara: "", dave: "", s1: "", s2: "" };

const as = async (uid: string | null, sql: string, params: unknown[] = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role;"); }
};
const root = (sql: string, params: unknown[] = []) => db.query(sql, params);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(PRELUDE);
  await db.exec(fs.readFileSync(path.resolve(__dirname, "../../supabase/migrations/0001_studio_core.sql"), "utf8"));
  const u = async (e: string) => ((await root("insert into auth.users(email) values ($1) returning id", [e])).rows[0] as { id: string }).id;
  ids.alice = await u("alice@a"); ids.bob = await u("bob@a"); ids.cara = await u("cara@b"); ids.dave = await u("dave@a");
  ids.s1 = ((await root("insert into studios(slug,name,plan,settings) values ('lens','Lens','studio','{\"name\":\"Lens\"}') returning id")).rows[0] as { id: string }).id;
  ids.s2 = ((await root("insert into studios(slug,name,plan) values ('other','Other','pro') returning id")).rows[0] as { id: string }).id;
  await root("insert into studio_members(studio_id,user_id,email,role) values ($1,$2,'alice@a','owner'),($1,$3,'bob@a','editor'),($4,$5,'cara@b','owner')", [ids.s1, ids.alice, ids.bob, ids.s2, ids.cara]);
  const cust = ((await root("insert into customers(studio_id,name,phone) values ($1,'Priya','98765 43210') returning id", [ids.s1])).rows[0] as { id: string }).id;
  await root("insert into orders(studio_id,reference,customer_id,total,event_date) values ($1,'BCP-1',$2,50000,'2027-02-10')", [ids.s1, cust]);
  const oid = ((await root("select id from orders")).rows[0] as { id: string }).id;
  await root("insert into payments(studio_id,order_id,amount,utr,status) values ($1,$2,20000,'UTR1','verified')", [ids.s1, oid]);
});

describe("row level security", () => {
  it("lets a member read only their own studio", async () => {
    expect((await as(ids.alice, "select count(*)::int n from orders")).rows[0]).toEqual({ n: 1 });
    expect((await as(ids.cara, "select count(*)::int n from orders")).rows[0]).toEqual({ n: 0 });
    expect((await as(ids.cara, "select count(*)::int n from studios")).rows[0]).toEqual({ n: 1 });
  });
  it("shows a stranger and the public nothing", async () => {
    expect((await as(ids.dave, "select count(*)::int n from orders")).rows[0]).toEqual({ n: 0 });
    expect((await as(null, "select count(*)::int n from orders")).rows[0]).toEqual({ n: 0 });
    expect((await as(null, "select count(*)::int n from payments")).rows[0]).toEqual({ n: 0 });
  });
  it("hides money from editors but not orders", async () => {
    expect((await as(ids.bob, "select count(*)::int n from orders")).rows[0]).toEqual({ n: 1 });
    expect((await as(ids.bob, "select count(*)::int n from payments")).rows[0]).toEqual({ n: 0 });
    expect((await as(ids.bob, "select count(*)::int n from expenses")).rows[0]).toEqual({ n: 0 });
  });
  it("blocks writes by editors and by other studios", async () => {
    const upd = async (uid: string) => (await as(uid, "update orders set stage = 'quote' returning id")).rows.length;
    expect(await upd(ids.bob)).toBe(0);
    expect(await upd(ids.cara)).toBe(0);
    expect(await upd(ids.alice)).toBe(1);
    await expect(as(ids.cara, "insert into expenses(studio_id,spent_on,amount) values ($1,'2027-01-01',5)", [ids.s1])).rejects.toThrow();
  });
  it("does not let a studio change its own plan", async () => {
    await expect(as(ids.alice, "update studios set plan = 'pro' where id = $1", [ids.s1])).rejects.toThrow();
    expect((await as(ids.alice, "update studios set name = 'Lens Studio' where id = $1 returning name", [ids.s1])).rows[0]).toEqual({ name: "Lens Studio" });
  });
});

describe("rules in the database", () => {
  it("refuses a second verified payment with the same UTR in a studio", async () => {
    const oid = ((await root("select id from orders")).rows[0] as { id: string }).id;
    await expect(root("insert into payments(studio_id,order_id,amount,utr,status) values ($1,$2,10,'UTR1','verified')", [ids.s1, oid])).rejects.toThrow();
    await root("insert into payments(studio_id,order_id,amount,utr,status) values ($1,$2,10,'UTR1','pending')", [ids.s1, oid]);
  });
  it("keeps one owner and enforces plan limits", async () => {
    await expect(root("delete from studio_members where user_id = $1", [ids.alice])).rejects.toThrow(/last_owner/);
    await root("update studios set plan = 'starter' where id = $1", [ids.s1]); // limit: 1 admin login, 15 orders
    await expect(root("insert into studio_members(studio_id,user_id,email,role) values ($1,$2,'dave@a','frontdesk')", [ids.s1, ids.dave])).rejects.toThrow(/plan_limit_admins/);
    const cust = ((await root("select id from customers")).rows[0] as { id: string }).id;
    for (let i = 2; i <= 15; i++) await root("insert into orders(studio_id,reference,customer_id,total) values ($1,$2,$3,1)", [ids.s1, "R" + i, cust]);
    await expect(root("insert into orders(studio_id,reference,customer_id,total) values ($1,'R16',$2,1)", [ids.s1, cust])).rejects.toThrow(/plan_limit_orders/);
    await root("update studios set plan = 'studio' where id = $1", [ids.s1]);
  });
  it("records payment changes in the audit log, readable by the owner only", async () => {
    expect(Number((await as(ids.alice, "select count(*)::int n from audit_log")).rows[0]!.n as number)).toBeGreaterThan(0);
    expect((await as(ids.bob, "select count(*)::int n from audit_log")).rows[0]).toEqual({ n: 0 });
  });
});

describe("public functions", () => {
  it("finds a studio by its web address without exposing tables", async () => {
    const r = (await as(null, "select public.studio_for_host('lens.example.com') s")).rows[0] as { s: { slug: string; name: string } };
    expect(r.s.slug).toBe("lens"); expect(r.s.name).toBe("Lens");
    expect((await as(null, "select public.studio_for_host('nobody.example.com') s")).rows[0]).toEqual({ s: null });
  });
  it("lets a customer see their booking with reference and phone, not otherwise", async () => {
    const ok = (await as(null, "select public.portal_lookup($1,'BCP-1','+91 98765-43210') r", [ids.s1])).rows[0] as { r: { paid: number; total: number } };
    expect(ok.r.total).toBe(50000); expect(ok.r.paid).toBe(20000);
    expect((await as(null, "select public.portal_lookup($1,'BCP-1','9000000000') r", [ids.s1])).rows[0]).toEqual({ r: null });
    expect((await as(null, "select public.portal_lookup($1,'BCP-1','9876543210') r", [ids.s2])).rows[0]).toEqual({ r: null });
  });
  it("toggles a favourite for the right customer only", async () => {
    expect((await as(null, "select public.portal_toggle_favourite($1,'BCP-1','9876543210','IMG_1') r", [ids.s1])).rows[0]).toEqual({ r: true });
    expect((await as(null, "select public.portal_toggle_favourite($1,'BCP-1','9876543210','IMG_1') r", [ids.s1])).rows[0]).toEqual({ r: false });
    await expect(as(null, "select public.portal_toggle_favourite($1,'BCP-1','9000000000','IMG_1')", [ids.s1])).rejects.toThrow(/not_found/);
  });
});
