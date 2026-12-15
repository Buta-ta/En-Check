import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { creerHandlerNotificationsHeures } from '../../lib/handlerNotificationsHeures'

// Postgres local et adaptateur PostgREST simulé : pas une authentification ni
// une exécution Edge Supabase réelle. Aucun accès aux données de production.
const ENT = '11111111-1111-4111-8111-111111111111'
const EMP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ADMIN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const secret = 'a'.repeat(40)
let db, client, handler
const req = () => new Request('https://example.invalid/', { method: 'POST', headers: { 'x-notifications-secret': secret } })
const rpcNames = { encheck_heures_planifier: [], encheck_heures_file_reclamer: ['p_limite'],
  encheck_heures_file_confirmer: ['p_entreprise','p_periode','p_revision','p_jeton','p_heures'],
  encheck_heures_file_echouer: ['p_entreprise','p_periode','p_revision','p_jeton'] }
function fauxPostgrest({ apresLecture } = {}) {
  return {
    rpc: async (nom, params = {}) => {
      try {
        const args = rpcNames[nom].map((cle) => params[cle])
        const placeholders = args.map((_,i) => `$${i+1}`).join(',')
        if (nom === 'encheck_heures_file_reclamer') {
          const r = await db.query(`select enterprise_id, periode::text, revision, jeton from public.${nom}(${placeholders})`, args)
          return { data: r.rows, error: null }
        }
        const r = await db.query(`select public.${nom}(${placeholders}) as value`, args)
        return { data: r.rows[0].value, error: null }
      } catch (e) { return { data: null, error: { message: e.message } } }
    },
    from: (table) => {
      let cols = '*', conditions = [], valeurs = [], tri = '', bornes = ''
      const add = (s, val) => { valeurs.push(val); conditions.push(`${s} $${valeurs.length}`); return q }
      const execute = async () => {
        try {
          const where = conditions.length ? `where ${conditions.join(' and ')}` : ''
          const r = await db.query(`select ${cols} from public.${table} ${where} ${tri} ${bornes}`, valeurs)
          const total = await db.query(`select count(*)::int as n from public.${table} ${where}`, valeurs)
          if (apresLecture) await apresLecture(table)
          return { data: JSON.parse(JSON.stringify(r.rows)), count: total.rows[0].n, error: null }
        } catch (e) { return { data: null, error: { message: e.message } } }
      }
      const q = {
        select: (x) => { cols = x; return q }, eq: (c,v) => add(`${c} =`,v),
        is: (c) => { conditions.push(`${c} is null`); return q },
        gte: (c,v) => add(`${c} >=`,v), lt: (c,v) => add(`${c} <`,v),
        or: () => { valeurs.push(ENT); conditions.push(`(enterprise_id = $${valeurs.length} or enterprise_id is null)`); return q },
        order: (c) => { tri = `order by ${c} asc`; return q },
        range: (a,b) => { bornes = `limit ${b-a+1} offset ${a}`; return execute() },
        limit: (n) => { bornes = `limit ${n}`; return execute() },
      }
      return q
    },
  }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.admins(id uuid primary key,role text);
    create table public.enterprises(id uuid primary key,timezone text,country_code text,is_active boolean);
    create table public.employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create table public.attendances(id uuid primary key default gen_random_uuid(),enterprise_id uuid,employee_id uuid,check_type text,check_time timestamptz,is_auto_closed boolean,anomalie text,estimation_validee_le timestamptz,estimation_remplacee_le timestamptz);
    create table public.employee_payroll_profiles(id uuid primary key default gen_random_uuid(),enterprise_id uuid,employee_id uuid,is_active boolean,salary_type text,base_salary numeric,contract_hours_per_month numeric);
    create table public.payroll_settings(id uuid primary key default gen_random_uuid(),enterprise_id uuid,include_overtime_in_payroll boolean,hourly_divisor numeric);
    create table public.encheck_reglages_pointage(id uuid primary key default gen_random_uuid(),enterprise_id uuid,cle text,valeur jsonb);
    create table public.public_holidays(id uuid primary key default gen_random_uuid(),enterprise_id uuid,country_code text,date date,is_recurring boolean);
    create table public.enterprise_holiday_overrides(id uuid primary key default gen_random_uuid(),enterprise_id uuid,holiday_id uuid,is_enabled boolean);
    create table public.encheck_taux_heures_complementaires(id uuid primary key default gen_random_uuid(),enterprise_id uuid,date_effet date,maj_le timestamptz);
    create function public.encheck_heures_execution_saine() returns boolean language sql stable as $$ select coalesce(nullif(current_setting('app.worker_ok',true),''),'true') = 'true' $$;
    create function public.current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('app.admin_id',true),'')::uuid $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
    create function public.encheck_est_super_admin() returns boolean language sql stable as $$ select false $$;
    create function public.admin_has_access_to_enterprise(e uuid) returns boolean language sql stable as $$ select e = '${ENT}'::uuid $$;
    insert into public.admins values ('${ADMIN}','admin');
    insert into public.enterprises values ('${ENT}','UTC','BJ',true);
    insert into public.employees values ('${EMP}','${ENT}',true);
    insert into public.employee_payroll_profiles(enterprise_id,employee_id,is_active,salary_type,base_salary,contract_hours_per_month) values ('${ENT}','${EMP}',true,'monthly',173330,86.67);
    insert into public.payroll_settings(enterprise_id,include_overtime_in_payroll,hourly_divisor) values ('${ENT}',true,173.33);
  `)
  for (const f of ['notifications_heures_isolees.sql','notifications_heures_file.sql','notifications_heures_declencheurs.sql','notifications_heures_sante.sql']) await db.exec(readFileSync(`docs/diagnostics/brouillons/${f}`, 'utf8'))
  await db.exec('update public.encheck_notifications_configuration set circuit_valide=true')
  await db.query("select set_config('app.admin_id',$1,false)", [ADMIN])
  client = fauxPostgrest(); handler = creerHandlerNotificationsHeures({ client, secret })
})
afterAll(async () => { await db?.close() })

describe('circuit local bout en bout — sources, file et lecture', () => {
  it('ne confirme le vide qu’après un calcul récent, puis invalide à la modification', async () => {
    await expect(db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rejects.toThrow(/indisponible/i)
    const result = await handler(req())
    expect(result.status).toBe(200)
    expect((await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows).toEqual([])
    await db.query("insert into public.attendances(enterprise_id,employee_id,check_type,check_time,is_auto_closed) values($1,$2,'in',now(),false)", [ENT,EMP])
    await expect(db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rejects.toThrow(/indisponible/i)
    expect((await handler(req())).status).toBe(200)
    expect((await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows).toEqual([])
  })
  it('une dette réelle crée une seule alerte, lisible individuellement et sans doublon après recalcul', async () => {
    await db.exec('delete from public.attendances')
    const now = new Date()
    const lundi = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    lundi.setUTCDate(1 + ((8 - lundi.getUTCDay()) % 7))
    for (let i = 0; i < 5; i++) {
      const d = new Date(lundi); d.setUTCDate(lundi.getUTCDate() + i)
      const jour = d.toISOString().slice(0,10)
      await db.query(`insert into public.attendances(enterprise_id,employee_id,check_type,check_time,is_auto_closed)
        values($1,$2,'in',$3,false),($1,$2,'out',$4,false)`, [ENT, EMP, `${jour}T07:00:00Z`, `${jour}T13:00:00Z`])
    }
    expect((await handler(req())).status).toBe(200)
    let lignes = (await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows
    expect(lignes).toHaveLength(1)
    expect(lignes[0].type).toBe('heures_complementaires_en_attente')
    await db.query('select public.encheck_marquer_notification_lue($1)', [lignes[0].id])
    expect((await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows).toEqual([])
    await db.query('update public.payroll_settings set hourly_divisor=hourly_divisor where enterprise_id=$1', [ENT])
    await expect(db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rejects.toThrow(/indisponible/i)
    expect((await handler(req())).status).toBe(200)
    lignes = (await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows
    expect(lignes).toEqual([])
    expect((await db.query('select count(*)::int as n from public.encheck_notifications_entreprise')).rows[0].n).toBe(1)
  })
  it('rejette une mutation concurrente pendant la lecture et reprend le travail', async () => {
    await db.query('update public.payroll_settings set hourly_divisor=hourly_divisor where enterprise_id=$1', [ENT])
    let modifie = false
    const concurrent = fauxPostgrest({ apresLecture: async (table) => {
      if (table === 'attendances' && !modifie) {
        modifie = true
        await db.query('update public.payroll_settings set hourly_divisor=hourly_divisor where enterprise_id=$1', [ENT])
      }
    } })
    const r = await creerHandlerNotificationsHeures({ client: concurrent, secret })(req())
    expect(modifie).toBe(true)
    expect(r.status).toBe(503)
    await expect(db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rejects.toThrow(/indisponible/i)
    expect((await handler(req())).status).toBe(200)
    expect((await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows).toEqual([])
  })
})
