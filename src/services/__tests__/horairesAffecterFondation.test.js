import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const empAutre = '20000000-0000-0000-0000-000000000002'
const admin = '30000000-0000-0000-0000-000000000001'
const modele = '40000000-0000-0000-0000-000000000001'
let db, demain, apresDemain, avantHier
const config = (key, value) => db.query('select set_config($1,$2,false)', [`test.${key}`, value])
const perso = { debut: '20:00', fin: '06:00', jours: [1,2,3,4,5,6,7], pause: false, bascule: '04:00', tolerance_minutes: 0 }
async function affecter({ entreprise=ent, salarie=emp, effet=demain, portee='habituel', mode='general', model=null, details=null, attendu=null } = {}) {
  const { rows } = await db.query('select public.encheck_horaire_affecter_preparer($1,$2,$3,$4,$5,$6,$7,$8) as valeur', [entreprise,salarie,effet,portee,mode,model,details,attendu])
  return rows[0].valeur
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key, module_planning boolean, timezone text);
    create table employees(id uuid primary key, enterprise_id uuid);
    create table work_schedules(id uuid primary key, enterprise_id uuid, is_active boolean);
    create table employee_schedules(id uuid primary key, employee_id uuid references employees on delete cascade, schedule_id uuid);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select nullif(current_setting('test.session',true),'') = 'yes' $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select nullif(current_setting('test.mfa',true),'') = 'yes' $$;
    create function admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p = '${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('test.custom',true) = 'yes' then '${admin}'::uuid end $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select current_setting('test.permissions',true) = 'yes' and m='planning' and a in ('read','create','update') and e='${ent}'::uuid $$;
    insert into enterprises values ('${ent}',true,'Africa/Porto-Novo'),('${autre}',true,'Africa/Porto-Novo');
    insert into employees values ('${emp}','${ent}'),('${empAutre}','${autre}');
    insert into work_schedules values ('${modele}','${ent}',true);`)
  const dates = (await db.query("select ((clock_timestamp() at time zone 'Africa/Porto-Novo')::date + 1)::text as demain, ((clock_timestamp() at time zone 'Africa/Porto-Novo')::date + 2)::text as apres, ((clock_timestamp() at time zone 'Africa/Porto-Novo')::date - 1)::text as hier")).rows[0]
  demain=dates.demain; apresDemain=dates.apres; avantHier=dates.hier
  await db.exec(readFileSync('supabase/preparations/horaires/20261220140000_horaires_versions_fondation.sql', 'utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261220170000_horaires_affecter_fondation.sql', 'utf8'))
  await db.query("insert into encheck_horaire_modele_version(enterprise_id,modele_id,effet_le,etat,nom,debut,fin,jours,pause) values ($1,$2,$3,'horaire','Modèle','08:00','16:00',array[1,2]::smallint[],false)", [ent,modele,demain])
  await db.query('insert into encheck_horaire_general_version(enterprise_id,effet_le,modele_id) values ($1,$2,$3)', [ent,demain,modele])
  await config('actor',admin); await config('session','yes'); await config('mfa','yes')
})
afterAll(async () => { await db.close() })
describe('écriture versionnée préparatoire, non ouverte aux clients', () => {
  it('refuse une entreprise ou une personne hors périmètre et une date passée', async () => {
    await expect(affecter({ entreprise: autre, salarie: empAutre })).rejects.toThrow('Affectation indisponible')
    await expect(affecter({ salarie: empAutre })).rejects.toThrow('Affectation indisponible')
    await expect(affecter({ effet: avantHier })).rejects.toThrow('Choisissez une date future')
  })
  it('refuse une session ou des permissions incomplètes', async () => {
    await config('mfa','no'); await expect(affecter()).rejects.toThrow('Affectation indisponible'); await config('mfa','yes')
    await config('custom','yes'); await config('permissions','no'); await expect(affecter()).rejects.toThrow('Affectation indisponible')
    await config('permissions','yes'); const r = await affecter(); expect(r.effet_le).toBe(demain)
    await config('custom','no')
  })
  it('évite les conflits et ne permet pas de réécrire une période antérieure', async () => {
    await expect(affecter({ effet: apresDemain })).rejects.toThrow('Rechargez la fiche')
    const prior = (await db.query('select id from encheck_horaire_affectation_version where employee_id=$1',[emp])).rows[0].id
    await expect(affecter({ effet: demain, attendu: prior })).rejects.toThrow('Une décision existe déjà')
    const inserted = await affecter({ effet: apresDemain, attendu: prior, mode: 'modele', model: modele })
    const row = (await db.query('select * from encheck_horaire_affectation_version where id=$1',[inserted.id])).rows[0]
    expect(row).toMatchObject({ enterprise_id: ent, employee_id: emp, mode:'modele', modele_id:modele, auteur_id:admin })
  })
  it('isole une date précise et n’écrase pas la décision habituelle', async () => {
    const result = await affecter({ portee:'jour', mode:'personnel', details:perso })
    const sql = 'select encheck_horaire_version_resoudre($1,$2,$3) as val'
    expect((await db.query(sql,[ent,emp,demain])).rows[0].val).toMatchObject({ mode:'personnel', debut:'20:00:00', bascule:'04:00:00', tolerance_minutes:0 })
    expect((await db.query(sql,[ent,emp,apresDemain])).rows[0].val).toMatchObject({ mode:'modele', modele_id:modele })
    expect(result.portee).toBe('jour')
    await expect(affecter({ portee:'jour', mode:'personnel', details:perso })).rejects.toThrow('Rechargez la fiche')
  })
  it('rejette un modèle étranger, des heures inventées et une seconde portée non prévue', async () => {
    await expect(affecter({ portee:'jour', effet:apresDemain, mode:'modele', model:'40000000-0000-0000-0000-000000000002' })).rejects.toThrow('Modèle indisponible')
    await expect(affecter({ portee:'jour', effet:apresDemain, mode:'personnel', details:{ ...perso, fin:null } })).rejects.toThrow()
    await expect(affecter({ portee:'jour', effet:apresDemain, mode:'personnel', details:{ ...perso, debut:'24:00' } })).rejects.toThrow()
    await expect(affecter({ portee:'jour', effet:apresDemain, mode:'personnel', details:{ ...perso, pause:true, pause_debut:'12:00', pause_fin:'13:00' } })).rejects.toThrow('pause')
    await expect(affecter({ portee:'jour', effet:apresDemain, mode:'personnel', details:{ ...perso, jours:[1,1] } })).rejects.toThrow()
    await expect(affecter({ portee:'jour', effet:apresDemain, mode:'personnel', details:{ ...perso, inconnu:true } })).rejects.toThrow()
    await expect(affecter({ portee:'semaine' })).rejects.toThrow('Choix de planning indisponible')
    expect((await db.query('select count(*)::int as n from encheck_horaire_affectation_version')).rows[0].n).toBe(3)
  })
  it('refuse de confirmer un suivi général si aucun modèle général n’est connu à la date', async () => {
    const date = (await db.query('select ($1::date + 3)::text as d',[apresDemain])).rows[0].d
    await db.query('insert into encheck_horaire_general_version(enterprise_id,effet_le,modele_id) values ($1,$2,null)',[ent,date])
    await expect(affecter({ portee:'jour', effet:date, mode:'general' })).rejects.toThrow('Planning général indisponible')
  })
  it('la garde peut empêcher l’ancien chemin sans bloquer une écriture versionnée autorisée au propriétaire', async () => {
    await db.exec(readFileSync('supabase/preparations/horaires/20261220180000_horaires_garde_anciennes_ecritures.sql', 'utf8'))
    await db.exec('alter table employee_schedules enable trigger encheck_garde_anciennes_affectations; alter table work_schedules enable trigger encheck_garde_anciens_modeles; alter table employees enable trigger encheck_garde_transfert_horaires;')
    await expect(db.query('update work_schedules set is_active=false where id=$1',[modele])).rejects.toThrow('parcours historisé')
    expect((await affecter({ portee:'jour', effet:apresDemain, mode:'general' })).portee).toBe('jour')
  })
  it('reste inaccessible directement aux clients, même authentifiés', async () => {
    const rows = (await db.query("select has_function_privilege('authenticated','public.encheck_horaire_affecter_preparer(uuid,uuid,date,text,text,uuid,jsonb,bigint)','EXECUTE') as auth, has_function_privilege('anon','public.encheck_horaire_affecter_preparer(uuid,uuid,date,text,text,uuid,jsonb,bigint)','EXECUTE') as anon")).rows
    expect(rows[0]).toEqual({ auth:false, anon:false })
  })
})
