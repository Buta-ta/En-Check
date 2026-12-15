import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const admin = '30000000-0000-0000-0000-000000000001'
let db
const config = (key, value) => db.query('select set_config($1,$2,false)', [`test.${key}`, value])
const lire = async (entreprise = ent, salarie = emp, date = '2027-01-01') =>
  (await db.query('select encheck_horaire_version_lire($1,$2,$3) as resultat', [entreprise, salarie, date])).rows[0].resultat
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key, module_planning boolean);
    create table employees(id uuid primary key, enterprise_id uuid);
    create table work_schedules(id uuid primary key, enterprise_id uuid, is_active boolean);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select nullif(current_setting('test.session',true),'') = 'yes' $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select nullif(current_setting('test.mfa',true),'') = 'yes' $$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p = '${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('test.custom',true) = 'yes' then '${admin}'::uuid end $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select current_setting('test.permission',true) = 'yes' and m='planning' and a='read' and e='${ent}'::uuid $$;
    insert into enterprises values ('${ent}',true),('${autre}',true);
    insert into employees values ('${emp}','${ent}');`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261220140000_horaires_versions_fondation.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220150000_horaires_versions_lecture.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220160000_horaires_versions_periode.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220190000_horaires_choix_lecture.sql', 'utf8'))
  await db.exec(`insert into work_schedules values ('40000000-0000-0000-0000-000000000001','${ent}',true),('40000000-0000-0000-0000-000000000002','${autre}',true);
    insert into encheck_horaire_modele_version(enterprise_id,modele_id,effet_le,etat,nom,debut,fin,jours,pause) values
    ('${ent}','40000000-0000-0000-0000-000000000001','2027-01-02','horaire','Matin','08:00','16:00',array[1,2]::smallint[],false),
    ('${autre}','40000000-0000-0000-0000-000000000002','2026-01-01','horaire','Privé','09:00','17:00',array[1,2]::smallint[],false);`)
  await db.query("insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,mode,debut,fin,jours,pause) values ($1,$2,'2027-01-01','personnel','09:00','18:00',array[1,2]::smallint[],false)",[ent,emp])
  await config('actor', admin); await config('session','yes'); await config('mfa','yes')
})
afterAll(async () => { await db.close() })
describe('lecture sécurisée des versions horaires', () => {
  it('lit seulement une version déclarée et distingue une période inconnue', async () => {
    expect(await lire()).toMatchObject({ etat: 'connu', mode: 'personnel', debut: '09:00:00' })
    expect(await lire(ent,emp,'2026-12-31')).toEqual({ etat: 'inconnu' })
  })
  it('refuse société et salarié hors périmètre ainsi que les paramètres absents', async () => {
    await expect(lire(autre)).rejects.toThrow('Planning indisponible')
    await expect(lire(ent,admin)).rejects.toThrow('Planning indisponible')
    await expect(lire(null)).rejects.toThrow('Planning indisponible')
    await expect(lire(ent,emp,null)).rejects.toThrow('Planning indisponible')
  })
  it('exige session, MFA et lecture Planning du rôle personnalisé', async () => {
    await config('session','no'); await expect(lire()).rejects.toThrow(); await config('session','yes')
    await config('mfa',''); await expect(lire()).rejects.toThrow(); await config('mfa','yes')
    await config('custom','yes'); await config('permission','no'); await expect(lire()).rejects.toThrow()
    await config('permission','yes'); expect((await lire()).etat).toBe('connu')
    await config('custom','no')
  })
  it('indique le module désactivé sans retourner l’horaire', async () => {
    await db.query('update enterprises set module_planning=false where id=$1', [ent])
    expect(await lire()).toEqual({ etat: 'desactive' })
    await db.query('update enterprises set module_planning=true where id=$1', [ent])
  })
  it('résout une période bornée sans masquer les jours inconnus', async () => {
    const query = "select encheck_horaire_versions_lire_periode($1,$2,$3,$4) as resultat"
    const resultat = (await db.query(query,[ent,emp,'2026-12-31','2027-01-02'])).rows[0].resultat
    expect(resultat.etat).toBe('disponible')
    expect(resultat.jours.map(j => [j.jour,j.horaire.etat])).toEqual([
      ['2026-12-31','inconnu'],['2027-01-01','connu'],['2027-01-02','connu'],
    ])
    await expect(db.query(query,[ent,emp,'2027-01-02','2027-01-01'])).rejects.toThrow()
    await expect(db.query(query,[ent,emp,'2027-01-01','2028-01-02'])).rejects.toThrow()
    await expect(db.query(query,[autre,emp,'2027-01-01','2027-01-02'])).rejects.toThrow('Planning indisponible')
    await config('mfa','no')
    await expect(db.query(query,[ent,emp,'2027-01-01','2027-01-02'])).rejects.toThrow('Planning indisponible')
    await config('mfa','yes')
  })
  it('prépare les choix et leurs révisions sans sélectionner de modèle', async () => {
    const q = 'select encheck_horaire_choix_lire($1,$2,$3) as resultat'
    const initial = (await db.query(q,[ent,emp,'2027-01-01'])).rows[0].resultat
    expect(initial.horaire.mode).toBe('personnel')
    expect(initial.revision_habituelle).toMatch(/^\d+$/)
    expect(initial.revision_jour).toBeNull()
    expect(initial.modeles).toEqual([])
    const apres = (await db.query(q,[ent,emp,'2027-01-02'])).rows[0].resultat
    expect(apres.modeles).toEqual([{ id:'40000000-0000-0000-0000-000000000001', enterprise_id:ent, name:'Matin', is_active:true }])
    await expect(db.query(q,[autre,emp,'2027-01-02'])).rejects.toThrow('Planning indisponible')
    await config('mfa','no'); await expect(db.query(q,[ent,emp,'2027-01-02'])).rejects.toThrow(); await config('mfa','yes')
  })
  it('autorise la RPC mais pas les tables ni la fonction interne au rôle authentifié', async () => {
    await db.exec('set role authenticated')
    try {
      expect((await lire()).etat).toBe('connu')
      await expect(db.query('select * from encheck_horaire_affectation_version')).rejects.toThrow()
      await expect(db.query("select encheck_horaire_version_resoudre($1,$2,'2027-01-01')", [ent,emp])).rejects.toThrow()
    } finally { await db.exec('reset role') }
    const { rows } = await db.query("select has_function_privilege('anon','public.encheck_horaire_version_lire(uuid,uuid,date)','EXECUTE') as autorise")
    expect(rows[0].autorise).toBe(false)
  })
})
