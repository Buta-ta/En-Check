import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ENT = '11111111-1111-4111-8111-111111111111'
const AUTRE = '22222222-2222-4222-8222-222222222222'
let db
const lire = async (ent = ENT) => (await db.query('select * from public.encheck_notifications_non_lues($1)', [ent])).rows
const periode = async () => (await db.query("select date_trunc('month', clock_timestamp() at time zone 'UTC')::date::text as p")).rows[0].p

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.admins (id uuid primary key, role text not null);
    create table public.enterprises (id uuid primary key, timezone text);
    create function public.encheck_heures_execution_saine() returns boolean language sql stable as $$ select coalesce(nullif(current_setting('app.worker_ok',true),''),'true') = 'true' $$;
    create function public.current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('app.admin_id',true),'')::uuid $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_est_super_admin() returns boolean language sql stable as $$ select false $$;
    create function public.admin_has_access_to_enterprise(e uuid) returns boolean language sql stable as $$ select e = '${ENT}'::uuid $$;
    insert into public.admins values ('${A}', 'admin');
    insert into public.enterprises values ('${ENT}', 'UTC'), ('${AUTRE}', 'UTC');`)
  for (const f of ['notifications_heures_isolees.sql', 'notifications_heures_file.sql', 'notifications_heures_sante.sql']) {
    await db.exec(readFileSync(`docs/diagnostics/brouillons/${f}`, 'utf8'))
  }
})
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec("reset role; select set_config('app.worker_ok','true',false); delete from public.encheck_notifications_heures_file; delete from public.encheck_notifications_lues; delete from public.encheck_notifications_entreprise; update public.encheck_notifications_configuration set circuit_valide=true; update public.enterprises set timezone='UTC';")
  await db.query("select set_config('app.admin_id',$1,false)", [A])
})
async function succes(heures = 0) {
  const p = await periode()
  await db.query('select public.encheck_heures_file_invalider($1,$2)', [ENT,p])
  const [t] = (await db.query('select * from public.encheck_heures_file_reclamer(1)')).rows
  await db.query('select public.encheck_heures_file_confirmer($1,$2,$3,$4,$5)', [ENT,p,t.revision,t.jeton,heures])
  return p
}

describe('santé de la file avant lecture individuelle', () => {
  it('pas de travail ou travail en attente : indisponible, jamais vide', async () => {
    await db.exec('set role authenticated')
    await expect(lire()).rejects.toThrow(/indisponible/i)
    await db.exec('reset role')
    await db.query('select public.encheck_heures_file_invalider($1,$2)', [ENT, await periode()])
    await db.exec('set role authenticated')
    await expect(lire()).rejects.toThrow(/indisponible/i)
  })
  it('autorise vide confirmé et lecture individuelle après succès récent', async () => {
    const p = await succes(7)
    await db.exec('set role authenticated')
    const [n] = await lire(); expect(n.type).toBe('heures_complementaires_en_attente')
    await db.query('select public.encheck_marquer_notification_lue($1)', [n.id])
    expect(await lire()).toEqual([])
    await db.exec('reset role')
    await db.query('select public.encheck_heures_file_invalider($1,$2)', [ENT,p])
    await db.exec('set role authenticated')
    await expect(lire()).rejects.toThrow(/indisponible/i)
  })
  it('la santé périmée ou une période précédente en échec interdisent le vert', async () => {
    await succes()
    await db.exec("update public.encheck_notifications_heures_file set dernier_succes = clock_timestamp() - interval '16 minutes'")
    await db.exec('set role authenticated'); await expect(lire()).rejects.toThrow(/indisponible/i); await db.exec('reset role')
    await db.exec('update public.encheck_notifications_heures_file set dernier_succes = clock_timestamp()')
    await db.query("select public.encheck_heures_file_invalider($1, (date_trunc('month', now()) - interval '1 month')::date)", [ENT])
    await db.exec('set role authenticated'); await expect(lire()).rejects.toThrow(/indisponible/i)
  })
  it('refuse le vert quand le worker ne répond plus même si la file est récente', async () => {
    await succes()
    await db.exec("select set_config('app.worker_ok','false',false); set role authenticated")
    await expect(lire()).rejects.toThrow(/indisponible/i)
  })
  it('refuse une entreprise non autorisée et ne divulgue pas la santé', async () => {
    await succes(); await db.exec('set role authenticated')
    await expect(lire(AUTRE)).rejects.toThrow(/accès aux notifications refusé/i)
    await expect(db.query('select public.encheck_heures_file_saine($1)', [ENT])).rejects.toThrow(/permission denied/i)
  })
  it('refuse le fuseau inconnu et le verrou fermé', async () => {
    await succes(); await db.exec("update public.enterprises set timezone='Fuseau/Inexistant'")
    await db.exec('set role authenticated'); await expect(lire()).rejects.toThrow(/indisponible/i); await db.exec('reset role')
    await db.exec("update public.enterprises set timezone='UTC'; update public.encheck_notifications_configuration set circuit_valide=false")
    await db.exec('set role authenticated'); await expect(lire()).rejects.toThrow(/indisponible/i)
  })
})
