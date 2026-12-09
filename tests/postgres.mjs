import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
try {
  // Stand-ins for the platform schemas let a real PostgreSQL engine apply this game's migration.
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 grant usage on schema auth to authenticated;create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 create publication supabase_realtime;`)
  await db.exec(
    await readFile(
      new URL('../supabase/migrations/202612080001_rooms.sql', import.meta.url),
      'utf8',
    ),
  )
  const id = '00000000-0000-4000-8000-000000000001',
    other = '00000000-0000-4000-8000-000000000002',
    state = { code: 'ABC234', players: [{ id, gone: false }] }
  await db.exec('set role service_role')
  const commit = async (expected) =>
    (
      await db.query('select public.mpg_commit($1::jsonb,$2,true) as ok', [
        JSON.stringify(state),
        expected,
      ])
    ).rows[0].ok
  assert.equal(await commit(0), true)
  assert.equal(await commit(0), false)
  assert.equal(await commit(1), true)
  assert.equal(await commit(1), false)
  await db.exec("reset role;set role authenticated;set test.uid='" + id + "'")
  assert.equal((await db.query('select * from public.mpg_signals')).rows.length, 1)
  await db.exec("set test.uid='" + other + "'")
  assert.equal((await db.query('select * from public.mpg_signals')).rows.length, 0)
  await assert.rejects(() => db.query('select * from public.mpg_rooms'))
  await assert.rejects(() => commit(2))
  await db.exec('reset role')
  assert.equal(
    (await db.query("select public from storage.buckets where id='mpg-photos'")).rows[0].public,
    false,
  )
  console.log(
    'PostgreSQL migration, service-role CAS, member notification RLS and private bucket declaration passed',
  )
} finally {
  await db.close()
}
