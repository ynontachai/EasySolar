// Isolated PGlite validation; no network/database URL or Supabase credentials.
// Copy this file into a scratch dir with @electric-sql/pglite@0.6.4 installed.
// node price-list-foundation.check.mjs /absolute/path/to/EasySolar
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
const root = process.argv[2];
assert(root);
const db = new PGlite({ extensions: { btree_gist, citext, pgcrypto } });
const exec = (sql) => db.exec(sql);
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const id = { org: uid(1), other: uid(2), admin: uid(3), viewer: uid(4), reviewer: uid(5), otherAdmin: uid(6), super: uid(7), variant: uid(8), variant2: uid(9), book: uid(10), offer: uid(11), offer2: uid(12), model: uid(13), manufacturer: uid(14) };
const initial = "supabase/migrations/20261029000100_initial.sql";
const admin = "supabase/migrations/20261029000400_admin_identity_and_skus.sql";
const draft = "docs/architecture/price-list-foundation.draft.sql";
let passed=0;
async function check(name, fn) { await fn(); passed++; console.log("PASS",name); }
async function rejected(sql, code) {
  await assert.rejects(exec(sql), error => error.code === code);
}
await exec(`CREATE ROLE anon; CREATE ROLE authenticated;
  CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;`);
for (const file of [initial, admin, draft]) await exec(await readFile(join(root,file),"utf8"));
await exec(`
  INSERT INTO auth.users(id,email) VALUES ${[id.admin,id.viewer,id.reviewer,id.otherAdmin,id.super].map(x=>`('${x}','test@example.invalid')`).join(",")};
  INSERT INTO organization(id,name,slug) VALUES ('${id.other}','Synthetic other','test-other');
  INSERT INTO role_assignment(user_id,role_code,organization_id) VALUES
    ('${id.admin}','account_admin','${id.org}'),('${id.reviewer}','reviewer','${id.org}'),
    ('${id.otherAdmin}','account_admin','${id.other}'),('${id.super}','super_admin',NULL);
  INSERT INTO manufacturer(id,name) VALUES ('${id.manufacturer}','Synthetic');
  INSERT INTO product_model(id,manufacturer_id,category,exact_model) VALUES ('${id.model}','${id.manufacturer}','inverter','TEST');
  INSERT INTO product_variant(id,organization_id,product_model_id,sku,variant_label,created_by,updated_by) VALUES 
   ('${id.variant}','${id.org}','${id.model}','TEST-A','Test','${id.admin}','${id.admin}'),
   ('${id.variant2}','${id.other}','${id.model}','TEST-B','Test','${id.otherAdmin}','${id.otherAdmin}');
  INSERT INTO commerce_price_book(id,organization_id,code,name,created_by) VALUES ('${id.book}','${id.org}','TEST','Test','${id.admin}');
  INSERT INTO commerce_offer(id,organization_id,price_book_id,product_variant_id,created_by) VALUES ('${id.offer}','${id.org}','${id.book}','${id.variant}','${id.admin}');
`);
function price(from,to,amount="100.50",status="published",currency="THB",tax="exclusive") {
  return `INSERT INTO commerce_price_version(organization_id,offer_id,currency,unit_price,price_basis,tax_inclusion,effective_from,effective_to,status,source_reference,created_by,published_by,published_at)
    VALUES ('${id.org}','${id.offer}','${currency}',${amount},'per_unit','${tax}','${from}',${to ? `'${to}'` : "NULL"},'${status}','synthetic-test','${id.admin}',${status === "published" ? `'${id.admin}',now()` : "NULL,NULL"})`;
}
await check("published price and adjacent interval",async()=> {
  await exec(price("2027-01-01T00:00:00+07","2027-02-01T00:00:00+07"));
  await exec(price("2027-02-01T00:00:00+07",null,"200.50"));
});
await check("published interval overlap rejected",()=>rejected(price("2027-01-15T00:00:00+07","2027-02-15T00:00:00+07"),"23P01"));
await check("overlapping draft allowed; never used for current price",()=>exec(price("2027-01-15","2027-03-01","999.99","draft")));
await check("zero/negative, fractional satang, invalid currency/tax/period rejected",async()=>{
  for (const amount of ["0","-5","0.001","'NaN'","'Infinity'"]) await rejected(price("2026-01-01","2026-01-02",amount,"draft"),"23514");
  await rejected(price("2026-01-01","2026-01-02","100","draft","USD"),"23514");
  await rejected(price("2026-01-01","2026-01-02","100","draft","THB","unknown"),"23514");
  await rejected(price("2026-01-02","2026-01-01","100","draft"),"23514");
});
await check("wrong-organization SKU and duplicate offer rejected",async()=>{
  const offer=(variant)=>`INSERT INTO commerce_offer(id,organization_id,price_book_id,product_variant_id,created_by) VALUES ('${id.offer2}','${id.org}','${id.book}','${variant}','${id.admin}')`;
  await rejected(offer(id.variant2),"23503");
  await rejected(offer(id.variant),"23505");
});
await check("current price selection ignores future, expired and draft versions",async()=>{
  for (const [at,expected] of [["2026-12-31T23:59:59+07",null],["2027-01-01T00:00:00+07","100.50"],["2027-02-01T00:00:00+07","200.50"]]) {
    const {rows}=await db.query("SELECT unit_price::text AS price FROM commerce_price_version WHERE offer_id=$1 AND status='published' AND effective_from <= $2::timestamptz AND (effective_to IS NULL OR effective_to > $2::timestamptz)",[id.offer,at]);
    assert.equal(rows[0]?.price ?? null,expected);
    assert.ok(rows.length <= 1);
  }
});
for (const [role,actor,expected] of [["authenticated",id.admin,3],["authenticated",id.super,3],["authenticated",id.viewer,0],["authenticated",id.reviewer,0],["authenticated",id.otherAdmin,0]]) {
  await check(`scoped read actor ${actor.slice(-2)} => ${expected}`,async()=>{
    await exec(`SET ROLE ${role}; SELECT set_config('request.jwt.claim.sub','${actor}',false)`);
    const {rows}=await db.query("SELECT count(*)::int AS count FROM commerce_price_version");
    assert.equal(rows[0].count,expected);
    await rejected("UPDATE commerce_price_version SET unit_price=1","42501");
    await exec("RESET ROLE");
  });
}
await check("anonymous is denied all price tables",async()=>{
  await exec("SET ROLE anon");
  for (const table of ["commerce_price_book","commerce_offer","commerce_price_version"]) await rejected(`SELECT * FROM ${table}`,"42501");
  await exec("RESET ROLE");
});
console.log(`${passed} isolated checks passed; not a live Supabase or production migration test`);
await db.close();
