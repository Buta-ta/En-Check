import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const empAutre = '20000000-0000-0000-0000-000000000002'
let db
const salarie = async token => (await db.query('select encheck_mode_pause_salarie($1) r', [token])).rows[0].r
const borne = async token => (await db.query('select encheck_mode_pause_borne($1) r', [token])).rows[0].r

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table public.enterprises(id uuid primary key,module_planning boolean,is_active boolean);
    create table public.employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    insert into enterprises values ('${ent}',true,true),('${autre}',false,true);
    insert into employees values ('${emp}','${ent}',true),('${empAutre}','${autre}',true);
    create function encheck_employe_profil(t text) returns jsonb language sql stable as $$
      select case t when 'salarie1' then jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${emp}','enterprise_id','${ent}'))
      when 'salarie2' then jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${empAutre}','enterprise_id','${autre}'))
      when 'incoherent' then jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${emp}','enterprise_id','${autre}'))
      else jsonb_build_object('ok',false) end $$;
    create function encheck_borne_scope(t text) returns jsonb language sql stable as $$
      select case t when 'borne1' then jsonb_build_object('ok',true,'enterprise_id','${ent}')
      when 'borne2' then jsonb_build_object('ok',true,'enterprise_id','${autre}') else jsonb_build_object('ok',false) end $$;`)
  await db.exec(readFileSync('supabase/migrations/20261217170550_mode_pause_entreprise_pointage.sql', 'utf8'))
})
afterAll(async () => { await db?.close() })
beforeEach(async () => { await db.exec('begin') })
afterEach(async () => { await db.exec('rollback') })

describe('choix serveur de lecture de pause par entreprise', () => {
  it('historique par défaut, Planning distinct du choix session', async () => {
    expect(await salarie('salarie1')).toEqual({ ok: true, enterprise_id: ent, planning_actif: true, mode: 'historique' })
    expect(await borne('borne2')).toEqual({ ok: true, enterprise_id: autre, planning_actif: false, mode: 'historique' })
  })
  it('refuse les jetons invalides et profils de périmètre incohérent', async () => {
    for (const t of [null, '', 'mauvais', 'incoherent']) expect(await salarie(t)).toEqual({ ok: false })
    expect(await borne('mauvais')).toEqual({ ok: false })
  })
  it('refuse une entreprise ou un salarié devenus inactifs', async () => {
    await db.query('update employees set is_active=false where id=$1', [emp])
    expect(await salarie('salarie1')).toEqual({ ok: false })
    await db.query('update enterprises set is_active=false where id=$1', [ent])
    expect(await borne('borne1')).toEqual({ ok: false })
  })
  it('même une autorisation explicite ne contourne pas le verrou technique initial', async () => {
    await db.query('insert into encheck_mode_pause_entreprise values ($1,true)', [ent])
    expect(await salarie('salarie1')).toMatchObject({ mode: 'historique' })
    expect(await borne('borne1')).toMatchObject({ mode: 'historique' })
  })
  it('après simulation de levée du verrou, isole par entreprise et respecte Planning', async () => {
    await db.exec('create or replace function public.encheck_mode_pause_session_prete() returns boolean language sql immutable as $$ select true $$')
    await db.query('insert into encheck_mode_pause_entreprise values ($1,true),($2,true)', [ent, autre])
    expect(await salarie('salarie1')).toMatchObject({ enterprise_id: ent, mode: 'session' })
    expect(await borne('borne2')).toMatchObject({ enterprise_id: autre, mode: 'historique', planning_actif: false })
    await db.query('update enterprises set module_planning=true where id=$1', [autre])
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=false where enterprise_id=$1', [ent])
    expect(await salarie('salarie1')).toMatchObject({ mode: 'historique' })
    expect(await salarie('salarie2')).toMatchObject({ enterprise_id: autre, mode: 'session' })
  })
  it.each(['anon', 'authenticated'])('autorise %s à lire uniquement son périmètre, pas à modifier la liste', async role => {
    await db.exec(`set local role ${role}`)
    expect(await salarie('salarie1')).toMatchObject({ enterprise_id: ent, mode: 'historique' })
    expect(await borne('borne2')).toMatchObject({ enterprise_id: autre, mode: 'historique' })
    await expect(db.query('select * from encheck_mode_pause_entreprise')).rejects.toThrow(/permission denied/i)
  })
  it('après bascule une révocation bloque la lecture au lieu de revenir silencieusement à l’historique', async () => {
    const sql = readFileSync('supabase/migrations/20261217171338_mode_pause_retrait_sans_repli.sql', 'utf8')
      .replace(/^begin;$/m, '').replace(/^commit;$/m, '')
    await db.exec(sql)
    expect(await salarie('salarie1')).toMatchObject({ mode: 'historique' })
    await db.query('insert into encheck_mode_pause_entreprise(enterprise_id,session_autorisee) values($1,true)', [ent])
    expect(await salarie('salarie1')).toMatchObject({ mode: 'indisponible' })
    await db.query('update encheck_mode_pause_entreprise set bascule_effectuee=true where enterprise_id=$1', [ent])
    expect(await borne('borne1')).toMatchObject({ mode: 'indisponible' })
    await db.exec('create or replace function public.encheck_mode_pause_session_prete() returns boolean language sql immutable as $$ select true $$')
    expect(await salarie('salarie1')).toMatchObject({ mode: 'session' })
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=false where enterprise_id=$1', [ent])
    expect(await borne('borne1')).toMatchObject({ mode: 'indisponible' })
    await db.exec('savepoint refus_effacement')
    await expect(db.query('delete from encheck_mode_pause_entreprise where enterprise_id=$1', [ent])).rejects.toThrow(/suppression interdite/)
    await db.exec('rollback to savepoint refus_effacement; release savepoint refus_effacement; savepoint refus_historique')
    await expect(db.query('update encheck_mode_pause_entreprise set bascule_effectuee=false where enterprise_id=$1', [ent])).rejects.toThrow(/retour historique non automatique/)
    await db.exec('rollback to savepoint refus_historique; release savepoint refus_historique')
    expect(await salarie('salarie1')).toMatchObject({ mode: 'indisponible' })
    // Le garde-fou ne doit pas bloquer la suppression en cascade de l'entreprise.
    await db.query('delete from enterprises where id=$1', [ent])
    expect((await db.query('select count(*)::int n from encheck_mode_pause_entreprise')).rows[0].n).toBe(0)
  })
  it('publie des enveloppes à jeton qui refusent tant que le moteur ou la bascule manque', async () => {
    const sansTransaction = path => readFileSync(path, 'utf8').replace(/^begin;$/m, '').replace(/^commit;$/m, '')
    await db.exec(sansTransaction('supabase/migrations/20261217171338_mode_pause_retrait_sans_repli.sql'))
    await db.exec(sansTransaction('supabase/migrations/20261217183544_pause_session_enveloppes_verrouillees.sql'))
    const lireSalarie = async t => (await db.query('select encheck_semaine_pause_session_salarie($1) r', [t])).rows[0].r
    const lireBorne = async (t, p) => (await db.query('select encheck_semaine_pause_session_borne($1,$2) r', [t,p])).rows[0].r
    for (const role of ['anon','authenticated']) {
      await db.exec(`savepoint test_role; set local role ${role}`)
      expect(await lireSalarie('salarie1')).toEqual({ ok: false })
      expect(await lireSalarie('mauvais')).toEqual({ ok: false })
      expect(await lireBorne('borne1',emp)).toEqual({ ok: false })
      await db.exec('rollback to savepoint test_role; release savepoint test_role')
    }
    // Une autorisation et un verrou simulés ne suffisent pas sans moteur.
    await db.query('insert into encheck_mode_pause_entreprise(enterprise_id,session_autorisee,bascule_effectuee) values ($1,true,true)', [ent])
    await db.exec('create or replace function public.encheck_mode_pause_session_prete() returns boolean language sql immutable as $$ select true $$')
    expect(await lireSalarie('salarie1')).toEqual({ ok: false })
    expect(await lireBorne('borne1',emp)).toEqual({ ok: false })
    // Cette simulation n'est jamais déployée : elle vérifie l'aiguillage et la révocation.
    await db.exec(`create function public.encheck_semaine_pause_session_identifiee(uuid,uuid,timestamptz)
      returns jsonb language sql stable as $$ select jsonb_build_object('ok',true,'enterprise_id',$1,'employee_id',$2,'etat','inconnu') $$`)
    expect(await lireSalarie('salarie1')).toMatchObject({ ok: true, enterprise_id: ent, employee_id: emp, etat: 'inconnu' })
    expect(await lireBorne('borne1',emp)).toMatchObject({ ok: true, enterprise_id: ent, employee_id: emp })
    expect(await lireBorne('borne1',empAutre)).toEqual({ ok: false })
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=false where enterprise_id=$1', [ent])
    expect(await lireSalarie('salarie1')).toEqual({ ok: false })
    expect(await lireBorne('borne1',emp)).toEqual({ ok: false })
  })
  it('ne rend ni la fonction interne ni le verrou exécutables par les clients', async () => {
    const p = (await db.query(`select has_function_privilege('anon','encheck_mode_pause_interne(uuid)','execute') a,
      has_function_privilege('authenticated','encheck_mode_pause_session_prete()','execute') b`)).rows[0]
    expect(p).toEqual({ a: false, b: false })
  })
})
