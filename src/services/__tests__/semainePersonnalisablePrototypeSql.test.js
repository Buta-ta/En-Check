import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { preparerSemaine, semaineVide } from '../../components/planning/preparation/semaine'
import { chargerEditeurSemaine, enregistrerSemaine, chargerException, enregistrerException, annulerException } from '../../../supabase/preparations/horaires/editeurSemaine'
import { chargerSemaineAdmin, chargerTransitionAdmin, chargerTransitionSalarie, chargerTransitionBorne, chargerTransitionsGrille } from '../../../supabase/preparations/horaires/semainesVersions'
import { analyserParametresPointage } from '../../../supabase/preparations/horaires/parametresCalcul'
import { horaireCelluleTransition } from '../../lib/horaireCellulePlanning'

let db, lundi, mardi, veille
const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const modele = '30000000-0000-0000-0000-000000000001'
const semaine = () => {
  const s = semaineVide()
  s[0] = { ...s[0], actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00' }
  s[1] = { ...s[1], actif: true, debut: '09:00', fin: '18:00' }
  return preparerSemaine(s).jours
}
const ecrire = async (e, p, date, portee, mode, jours, attendu = null) => {
  await db.exec('savepoint avant_ecriture')
  try {
    const resultat = await db.query('select encheck_semaine_prototype_ecrire($1,$2,$3,$4,$5,$6,$7) id', [e,p,date,portee,mode,jours,attendu])
    await db.exec('release savepoint avant_ecriture')
    return resultat
  } catch (erreur) {
    await db.exec('rollback to savepoint avant_ecriture; release savepoint avant_ecriture')
    throw erreur
  }
}
const resoudre = async date => (await db.query('select encheck_semaine_prototype_resoudre($1,$2,$3) r',[ent,emp,date])).rows[0].r
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key, timezone text, module_planning boolean, is_active boolean);
    create table employees(id uuid primary key, enterprise_id uuid, is_active boolean);
    create table work_schedules(id uuid primary key, enterprise_id uuid, is_active boolean, is_default boolean, valide_du date, valide_au date, start_time time, end_time time, work_days integer[], has_break boolean, break_start time, break_end time, bascule time, late_tolerance_minutes integer);
    create table employee_schedules(employee_id uuid primary key, schedule_id uuid, is_active boolean, use_custom_hours boolean, custom_start_time time, custom_end_time time, custom_work_days integer[], custom_has_break boolean, custom_break_start time, custom_break_end time, custom_bascule time);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.acteur',true),'')::uuid $$;
    create function encheck_fiche_planning_autorise(p_enterprise uuid,p_action text) returns boolean language sql stable as $$ select p_enterprise='${ent}'::uuid and current_setting('test.permission',true)='oui' $$;
    create function encheck_employe_profil(t text) returns jsonb language sql stable as $$ select case when t='salarie-valide' then jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${emp}','enterprise_id','${ent}')) else jsonb_build_object('ok',false) end $$;
    create function encheck_borne_scope(t text) returns jsonb language sql stable as $$ select case when t='borne-valide' then jsonb_build_object('ok',true,'enterprise_id','${ent}') else jsonb_build_object('ok',false) end $$;
    insert into enterprises values ('${ent}','UTC',true,true),('${autre}','UTC',true,true);
    insert into employees values ('${emp}','${ent}',true);
    insert into work_schedules(id,enterprise_id,is_active) values ('${modele}','${ent}',true);`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261221100000_semaine_personnalisable.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221110000_semaine_lectures.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221120000_semaine_pause_pointage.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221130000_semaine_garde_anciens_clients.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221140000_semaine_conversion_ancien.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221150000_semaine_reprise_atomique.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221160000_semaine_coupure_lecture.sql','utf8'))
  const result = await db.query("select (current_date + (15-extract(isodow from current_date)::int))::text as lundi, (current_date + (16-extract(isodow from current_date)::int))::text as mardi, (current_date - 1)::text as veille")
  ;({ lundi, mardi, veille } = result.rows[0])
})
afterAll(() => db.close())
beforeEach(async () => { await db.exec(`begin; select set_config('test.acteur','${emp}',true); select set_config('test.permission','oui',true);`) })
afterEach(async () => { await db.exec('rollback') })

describe('prototype isolé de semaine versionnée', () => {
  it('convertit les horaires anciens sans inventer ni arrondir les données manquantes', async () => {
    const convertir = async (...args) => (await db.query('select encheck_semaine_convertir_ancien($1,$2,$3,$4,$5,$6) r', args)).rows[0].r
    const ligne = await convertir('08:00','17:00',[1,3],true,'12:00','13:00')
    expect(ligne).toHaveLength(7)
    expect(ligne[0]).toEqual({ jour: 1, actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00' })
    expect(ligne[1]).toEqual({ jour: 2, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null })
    expect(ligne[2].actif).toBe(true)
    expect(await convertir(null,null,[],null,null,null)).toEqual(preparerSemaine(semaineVide()).jours)
    for (const args of [
      ['08:00','17:00',null,false,null,null], ['08:00','17:00',[1,1],false,null,null],
      ['08:00','17:00',[0],false,null,null], ['08:00:01','17:00',[1],false,null,null],
      ['08:00','17:00',[1],null,null,null], ['08:00','17:00',[1],true,'12:00',null],
      ['08:00','17:00',[1],true,'18:00','19:00'], ['08:00','08:00',[1],false,null,null],
    ]) expect(await convertir(...args)).toBeNull()
    const nuit = await convertir('22:00','06:00',[7],true,'23:30','00:30')
    expect(nuit[6]).toMatchObject({ actif: true, debut: '22:00', pauseDebut: '23:30', pauseFin: '00:30' })
  })
  it('respecte la semaine, l’héritage et une exception datée sans modifier les autres jours', async () => {
    expect((await resoudre(veille)).etat).toBe('inconnu')
    await ecrire(ent,null,lundi,'semaine','general',semaine())
    await ecrire(ent,emp,lundi,'semaine','herite',null)
    expect(await resoudre(lundi)).toMatchObject({ etat: 'connu', source: 'general', horaire: { debut: '08:00' } })
    expect(await resoudre(mardi)).toMatchObject({ etat: 'connu', source: 'general', horaire: { debut: '09:00' } })
    const diff = semaine(); diff[1] = { ...diff[1], debut: '10:00', fin: '19:00' }
    await ecrire(ent,emp,mardi,'jour','personnel',diff)
    expect(await resoudre(mardi)).toMatchObject({ source: 'exception', horaire: { debut: '10:00' } })
    expect(await resoudre(lundi)).toMatchObject({ source: 'general', horaire: { debut: '08:00' } })
    const mardiSuivant = (await db.query('select ($1::date + 7)::text jour', [mardi])).rows[0].jour
    expect(await resoudre(mardiSuivant)).toMatchObject({ source: 'general', horaire: { debut: '09:00' } })
    expect((await resoudre(veille)).etat).toBe('inconnu')
  })
  it('attribue un modèle versionné et conserve ses versions antérieures', async () => {
    const initial = await db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,null) id', [ent, modele, lundi, semaine()])
    await db.query('select encheck_semaine_prototype_ecrire($1,$2,$3,$4,$5,$6,$7,$8)', [ent,emp,lundi,'semaine','modele',null,null,modele])
    expect(await resoudre(lundi)).toMatchObject({ source: 'modele', horaire: { debut: '08:00' } })
    const change = semaine(); change[1] = { ...change[1], debut: '10:00', fin: '19:00' }
    await db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,$5)', [ent,modele,mardi,change,initial.rows[0].id])
    expect(await resoudre(lundi)).toMatchObject({ horaire: { debut: '08:00' } })
    expect(await resoudre(mardi)).toMatchObject({ horaire: { debut: '10:00' } })
  })
  it('corrige la dernière semaine future par ajout et détecte les écrans périmés', async () => {
    const premiere = await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    const modifiee = semaine(); modifiee[0] = { ...modifiee[0], debut: '09:00', fin: '18:00' }
    const correction = await ecrire(ent,emp,lundi,'semaine','personnel',modifiee,premiere.rows[0].id)
    expect(await resoudre(lundi)).toMatchObject({ etat: 'connu', horaire: { debut: '09:00' } })
    expect(await resoudre(veille)).toEqual({ etat: 'inconnu' })
    await expect(ecrire(ent,emp,lundi,'semaine','personnel',semaine(),premiere.rows[0].id)).rejects.toThrow(/changé/)
    const versions = await db.query('select jours from encheck_semaine_prototype where employee_id=$1 order by id', [emp])
    expect(versions.rows.map(v => v.jours[0].debut)).toEqual(['08:00','09:00'])
    const nouvelle = await ecrire(ent,emp,mardi,'semaine','personnel',semaine(),correction.rows[0].id)
    await expect(ecrire(ent,emp,lundi,'semaine','personnel',semaine(),nouvelle.rows[0].id)).rejects.toThrow(/décision existe/)
    expect(await resoudre(lundi)).toMatchObject({ horaire: { debut: '09:00' } })
  })
  it('corrige la dernière version future d’un modèle sans modifier les autres dates', async () => {
    const debut = await db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,null) id', [ent,modele,lundi,semaine()])
    await db.query('select encheck_semaine_prototype_ecrire($1,$2,$3,$4,$5,$6,$7,$8)', [ent,emp,lundi,'semaine','modele',null,null,modele])
    const nouveau = semaine(); nouveau[0] = { ...nouveau[0], debut: '10:00', fin: '19:00' }
    await db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,$5)', [ent,modele,lundi,nouveau,debut.rows[0].id])
    expect(await resoudre(lundi)).toMatchObject({ source: 'modele', horaire: { debut: '10:00' } })
    expect(await resoudre(veille)).toEqual({ etat: 'inconnu' })
    const versions = await db.query('select jours from encheck_modele_semaine_prototype where modele_id=$1 order by id', [modele])
    expect(versions.rows.map(v => v.jours[0].debut)).toEqual(['08:00','10:00'])
    await db.exec('savepoint modele_perime')
    await expect(db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,$5)', [ent,modele,lundi,semaine(),debut.rows[0].id])).rejects.toThrow(/changé/)
    await db.exec('rollback to savepoint modele_perime; release savepoint modele_perime')
  })
  it('relie le contrat d’exception à sa lecture, son écriture et son annulation versionnées', async () => {
    await ecrire(ent,null,lundi,'semaine','general',semaine())
    await ecrire(ent,emp,lundi,'semaine','herite',null)
    const client = { rpc: async (nom, a) => {
      await db.exec('savepoint appel_exception')
      try {
        let r
        if (nom === 'encheck_exception_prototype_editeur') r = await db.query('select encheck_exception_prototype_editeur($1,$2,$3) r', [a.p_enterprise,a.p_employee,a.p_jour])
        else if (nom === 'encheck_semaine_prototype_ecrire') r = await db.query('select encheck_semaine_prototype_ecrire($1,$2,$3,$4,$5,$6,$7,$8) r', [a.p_enterprise,a.p_employee,a.p_effet,a.p_portee,a.p_mode,a.p_jours,a.p_attendu,a.p_modele])
        else if (nom === 'encheck_exception_prototype_annuler') r = await db.query('select encheck_exception_prototype_annuler($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_jour,a.p_attendu])
        else throw new Error('RPC inattendue')
        await db.exec('release savepoint appel_exception')
        return { data: r.rows[0].r, error: null }
      } catch {
        await db.exec('rollback to savepoint appel_exception; release savepoint appel_exception')
        return { data: null, error: true }
      }
    } }
    const cible = { enterpriseId: ent, employeeId: emp, jour: mardi }
    expect((await chargerException(client,cible)).version).toBeNull()
    const modifiee = semaine(); modifiee[1] = { ...modifiee[1], debut: '10:00', fin: '19:00' }
    await enregistrerException(client, { ...cible, jours: modifiee, version: null })
    const premiere = await chargerException(client,cible)
    expect(premiere.version).toMatchObject({ supprime: false, jours: modifiee })
    expect(await resoudre(mardi)).toMatchObject({ source: 'exception', horaire: { debut: '10:00' } })
    expect(await resoudre(lundi)).toMatchObject({ source: 'general', horaire: { debut: '08:00' } })
    await expect(enregistrerException(client, { ...cible, jours: modifiee, version: null })).rejects.toThrow('Planning indisponible')
    await annulerException(client, { ...cible, version: premiere.version.id })
    const annulee = await chargerException(client,cible)
    expect(annulee.version).toMatchObject({ supprime: true, jours: null })
    expect(annulee.version.id).not.toBe(premiere.version.id)
    expect(await resoudre(mardi)).toMatchObject({ source: 'general', horaire: { debut: '09:00' } })
    await expect(enregistrerException(client, { ...cible, jours: modifiee, version: premiere.version.id })).rejects.toThrow('Planning indisponible')
    await enregistrerException(client, { ...cible, jours: modifiee, version: annulee.version.id })
    expect(await resoudre(mardi)).toMatchObject({ source: 'exception', horaire: { debut: '10:00' } })
    expect(await resoudre(veille)).toEqual({ etat: 'inconnu' })
    await expect(enregistrerException(client, { ...cible, jour: veille, jours: modifiee, version: null })).rejects.toThrow('Planning indisponible')
    await expect(chargerException(client, { ...cible, enterpriseId: autre })).rejects.toThrow('Planning indisponible')
    const droits = await db.query("select has_function_privilege('authenticated','encheck_exception_prototype_editeur(uuid,uuid,date)','execute') a, has_function_privilege('anon','encheck_exception_prototype_editeur(uuid,uuid,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('corrige puis annule une exception par ajout, sans effacer les décisions', async () => {
    await ecrire(ent,null,lundi,'semaine','general',semaine())
    await ecrire(ent,emp,lundi,'semaine','herite',null)
    const une = semaine(); une[1] = { ...une[1], debut: '10:00', fin: '19:00' }
    const premiere = await ecrire(ent,emp,mardi,'jour','personnel',une)
    const autreJour = semaine(); autreJour[1] = { ...autreJour[1], debut: '11:00', fin: '20:00' }
    const correction = await ecrire(ent,emp,mardi,'jour','personnel',autreJour,premiere.rows[0].id)
    expect(await resoudre(mardi)).toMatchObject({ source: 'exception', horaire: { debut: '11:00' } })
    await db.query('select encheck_exception_prototype_annuler($1,$2,$3,$4)', [ent,emp,mardi,correction.rows[0].id])
    expect(await resoudre(mardi)).toMatchObject({ source: 'general', horaire: { debut: '09:00' } })
    const count = await db.query('select count(*)::int n from encheck_exception_prototype')
    expect(count.rows[0].n).toBe(3)
  })
  it('refuse une date passée, un autre établissement ou un refus de droit', async () => {
    await expect(ecrire(ent,emp,veille,'semaine','personnel',semaine())).rejects.toThrow()
    await expect(ecrire(autre,emp,lundi,'semaine','personnel',semaine())).rejects.toThrow()
    await db.exec("select set_config('test.permission','non',true)")
    await expect(ecrire(ent,emp,lundi,'semaine','personnel',semaine())).rejects.toThrow()
  })
  it('refuse les semaines mal formées, les conflits concurrents et les réécritures', async () => {
    const mauvaise = semaine(); mauvaise[1].jour = 1
    await expect(ecrire(ent,emp,lundi,'semaine','personnel',mauvaise)).rejects.toThrow()
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    await expect(ecrire(ent,emp,mardi,'semaine','personnel',semaine())).rejects.toThrow(/changé/)
    await expect(db.query('delete from encheck_semaine_prototype')).rejects.toThrow(/immuable/)
  })
  it('bloque les insertions directes rétroactives même pour le propriétaire', async () => {
    await db.exec('savepoint direct')
    await expect(db.query('insert into encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,jours,auteur_id) values($1,$2,$3,$4,$5,$6)', [ent,emp,veille,'personnel',semaine(),emp])).rejects.toThrow(/Date future/)
    await db.exec('rollback to savepoint direct; release savepoint direct')
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    await expect(db.exec('set constraints all immediate')).resolves.toBeDefined()
  })
  it('garde les tables fermées malgré une politique permissive accidentelle', async () => {
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    await db.exec('grant select on encheck_semaine_prototype to authenticated; create policy permissive_test on encheck_semaine_prototype for select to authenticated using(true); set local role authenticated')
    const result = await db.query('select count(*)::int n from encheck_semaine_prototype')
    expect(result.rows[0].n).toBe(0)
    await db.exec('reset role')
  })
  it('borne les lectures de période aux comptes, entreprises et jetons attendus', async () => {
    await ecrire(ent,null,lundi,'semaine','general',semaine())
    await ecrire(ent,emp,lundi,'semaine','herite',null)
    const admin = await db.query('select encheck_semaine_prototype_periode_admin($1,$2,$3,$4) r', [ent,emp,lundi,mardi])
    expect(admin.rows[0].r.jours.map(j => j.horaire.horaire.debut)).toEqual(['08:00','09:00'])
    const salarie = await db.query('select encheck_semaine_prototype_periode_salarie($1,$2,$3) r', ['salarie-valide',lundi,mardi])
    expect(salarie.rows[0].r).toMatchObject({ ok: true, etat: 'disponible' })
    const borne = await db.query('select encheck_semaine_prototype_periode_borne($1,$2,$3,$4) r', ['borne-valide',emp,lundi,mardi])
    expect(borne.rows[0].r).toMatchObject({ ok: true, etat: 'disponible' })
    const refus = await db.query('select encheck_semaine_prototype_periode_salarie($1,$2,$3) r', ['invalide',lundi,mardi])
    expect(refus.rows[0].r).toEqual({ ok: false })
    const mauvaisEmp = await db.query('select encheck_semaine_prototype_periode_borne($1,$2,$3,$4) r', ['borne-valide',autre,lundi,mardi])
    expect(mauvaisEmp.rows[0].r).toEqual({ ok: false })
    await db.exec("select set_config('test.permission','non',true)")
    await expect(db.query('select encheck_semaine_prototype_periode_admin($1,$2,$3,$4)', [ent,emp,lundi,mardi])).rejects.toThrow()
  })
  it('calcule la pause datée sans confondre repos, absence de pause et inconnu', async () => {
    const pause = async jour => (await db.query('select encheck_semaine_prototype_pause($1,$2,$3) r', [ent,emp,jour])).rows[0].r
    expect(await pause(veille)).toEqual({ etat: 'inconnu' })
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    expect(await pause(lundi)).toEqual({ etat: 'prevue', source: 'personnel', minutes: 60, debut: '12:00', fin: '13:00' })
    expect(await pause(mardi)).toEqual({ etat: 'sans_pause', source: 'personnel' })
    const mercredi = (await db.query('select ($1::date + 1)::text j', [mardi])).rows[0].j
    expect(await pause(mercredi)).toEqual({ etat: 'repos', source: 'personnel' })
    const nuit = semaine(); nuit[1] = { ...nuit[1], debut: '22:00', fin: '06:00', pause: true, pauseDebut: '23:30', pauseFin: '00:30' }
    await ecrire(ent,emp,mardi,'jour','personnel',nuit)
    expect(await pause(mardi)).toEqual({ etat: 'prevue', source: 'exception', minutes: 60, debut: '23:30', fin: '00:30' })
    expect(await pause(lundi)).toMatchObject({ etat: 'prevue', source: 'personnel', debut: '12:00' })
  })
  it('prépare la pause de Pointage en vérifiant le jeton et le périmètre à chaque appel', async () => {
    const salarie = async (jeton, jour) => (await db.query('select encheck_semaine_pause_salarie($1,$2) r', [jeton,jour])).rows[0].r
    const borne = async (jeton, personne, jour) => (await db.query('select encheck_semaine_pause_borne($1,$2,$3) r', [jeton,personne,jour])).rows[0].r
    expect(await salarie('invalide', lundi)).toEqual({ ok: false })
    expect(await borne('borne-valide', autre, lundi)).toEqual({ ok: false })
    expect(await salarie('salarie-valide', veille)).toEqual({ ok: true, trouvee: false, etat: 'inconnu' })
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    expect(await salarie('salarie-valide', lundi)).toEqual({ ok: true, trouvee: true, etat: 'prevue', source: 'personnel', minutes: 60, debut: '12:00', fin: '13:00' })
    expect(await borne('borne-valide', emp, mardi)).toEqual({ ok: true, trouvee: false, etat: 'sans_pause', source: 'personnel' })
    await db.query('update employees set is_active=false where id=$1', [emp])
    expect(await salarie('salarie-valide', lundi)).toEqual({ ok: false })
    expect(await borne('borne-valide', emp, lundi)).toEqual({ ok: false })
    await db.query('update employees set is_active=true where id=$1', [emp])
    await db.query('update enterprises set is_active=false where id=$1', [ent])
    expect(await borne('borne-valide', emp, lundi)).toEqual({ ok: false })
    await db.query('update enterprises set is_active=true, module_planning=false where id=$1', [ent])
    expect(await salarie('salarie-valide', lundi)).toEqual({ ok: true, trouvee: false, etat: 'desactive' })
    const droits = await db.query("select has_function_privilege('anon','encheck_semaine_pause_salarie(text,date)','execute') s, has_function_privilege('anon','encheck_semaine_pause_borne(text,uuid,date)','execute') b")
    expect(droits.rows[0]).toEqual({ s: false, b: false })
  })
  it('fournit à l’éditeur la version attendue et une date minimale après la dernière décision', async () => {
    const editeur = async (entreprise, personne) => (await db.query('select encheck_semaine_prototype_editeur($1,$2) r', [entreprise, personne])).rows[0].r
    expect((await editeur(ent, emp)).version).toBeNull()
    const ajout = await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    const r = await editeur(ent, emp)
    expect(r.version).toMatchObject({ id: String(ajout.rows[0].id), effet_le: lundi, mode: 'personnel', jours: semaine() })
    expect(r.date_minimale).toBe(lundi)
    expect((await editeur(ent, null)).version).toBeNull()
    await db.exec('savepoint editeur_refus')
    await expect(editeur(autre, emp)).rejects.toThrow('Planning indisponible')
    await db.exec('rollback to savepoint editeur_refus; release savepoint editeur_refus')
    await db.exec("select set_config('test.permission','non',true); savepoint editeur_refus")
    await expect(editeur(ent, emp)).rejects.toThrow('Planning indisponible')
    await db.exec('rollback to savepoint editeur_refus; release savepoint editeur_refus')
  })
  it('prépare une coupure des anciens écrivains, désactivée par défaut', async () => {
    await db.query('insert into employee_schedules(employee_id,schedule_id) values($1,$2)', [emp,modele])
    await db.query('update employee_schedules set schedule_id=null where employee_id=$1', [emp])
    await db.query('insert into employees values($1,$2,true)', ['20000000-0000-0000-0000-000000000004',ent])
    await db.query('insert into encheck_semaine_transition_prototype(enterprise_id,effet_le,auteur_id) values($1,$2,$3)', [ent,lundi,emp])
    await db.exec(`create function ancien_ecrivain_test(p uuid) returns void language sql security definer as $$ update employee_schedules set schedule_id=null where employee_id=p $$;
      grant execute on function ancien_ecrivain_test(uuid) to authenticated;
      alter table employee_schedules enable trigger encheck_semaine_anciennes_affectations;
      alter table work_schedules enable trigger encheck_semaine_anciens_modeles;
      alter table employee_schedules enable trigger encheck_semaine_anciennes_affectations_truncate;
      alter table work_schedules enable trigger encheck_semaine_anciens_modeles_truncate;
      alter table employees enable trigger encheck_semaine_garde_transfert;
      alter table employees enable trigger encheck_semaine_garde_suppression;`)
    const interdit = async (sql, params = []) => {
      await db.exec('savepoint interdit')
      await expect(db.query(sql, params)).rejects.toThrow(/parcours versionné|parcours historisé/)
      await db.exec('rollback to savepoint interdit; release savepoint interdit')
    }
    await interdit('insert into employee_schedules(employee_id) values($1)', ['20000000-0000-0000-0000-000000000004'])
    await interdit('update employee_schedules set schedule_id=null')
    await interdit('delete from employee_schedules')
    await interdit('truncate employee_schedules')
    await interdit('update work_schedules set is_active=false')
    await interdit('delete from work_schedules')
    await interdit('update employees set enterprise_id=$1 where id=$2', [autre,emp])
    await interdit('delete from employees where id=$1', [emp])
    await db.exec('set local role authenticated')
    await interdit('select ancien_ecrivain_test($1)', [emp])
    await db.exec('reset role')
    // La nouvelle voie ne réécrit pas les tables historiques.
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    expect(await resoudre(lundi)).toMatchObject({ etat: 'connu', source: 'personnel' })
  })
  it('empêche aussi le transfert ou la suppression après une exception versionnée seule', async () => {
    await ecrire(ent,emp,mardi,'jour','personnel',semaine())
    await db.exec('alter table employees enable trigger encheck_semaine_garde_transfert; alter table employees enable trigger encheck_semaine_garde_suppression')
    for (const [requete, params] of [['update employees set enterprise_id=$1 where id=$2', [autre,emp]], ['delete from employees where id=$1', [emp]]]) {
      await db.exec('savepoint transfert')
      await expect(db.query(requete, params)).rejects.toThrow(/parcours historisé/)
      await db.exec('rollback to savepoint transfert; release savepoint transfert')
    }
  })
  it('relie le contrat JavaScript à SQL et refuse une sauvegarde concurrente périmée', async () => {
    const client = { rpc: async (nom, args) => {
      await db.exec('savepoint appel_client')
      try {
        let resultat
        if (nom === 'encheck_semaine_prototype_editeur') {
          resultat = await db.query('select encheck_semaine_prototype_editeur($1,$2) r', [args.p_enterprise,args.p_employee])
        } else if (nom === 'encheck_semaine_prototype_ecrire') {
          resultat = await db.query('select encheck_semaine_prototype_ecrire($1,$2,$3,$4,$5,$6,$7,$8) r', [args.p_enterprise,args.p_employee,args.p_effet,args.p_portee,args.p_mode,args.p_jours,args.p_attendu,args.p_modele])
        } else throw new Error('RPC inconnue')
        await db.exec('release savepoint appel_client')
        return { data: resultat.rows[0].r, error: null }
      } catch {
        await db.exec('rollback to savepoint appel_client; release savepoint appel_client')
        return { data: null, error: { message: 'refus' } }
      }
    } }
    const cible = { enterpriseId: ent, employeeId: emp }
    const lectureA = await chargerEditeurSemaine(client, cible)
    const lectureB = await chargerEditeurSemaine(client, cible)
    expect(lectureA.version).toBeNull()
    await enregistrerSemaine(client, { ...cible, effet: lundi, jours: semaine(), version: lectureA.version })
    await expect(enregistrerSemaine(client, { ...cible, effet: mardi, jours: semaine(), version: lectureB.version })).rejects.toThrow('Planning indisponible')
    const apres = await chargerEditeurSemaine(client, cible)
    expect(apres.version).toMatchObject({ effet: lundi, mode: 'personnel', jours: semaine() })
    expect(await resoudre(lundi)).toMatchObject({ etat: 'connu', horaire: { debut: '08:00' } })
    expect(await resoudre(veille)).toEqual({ etat: 'inconnu' })
  })
  it('ne donne aucun accès client aux prototypes', async () => {
    const { rows: [r] } = await db.query("select has_function_privilege('authenticated','encheck_semaine_prototype_ecrire(uuid,uuid,date,text,text,jsonb,bigint,uuid)','execute') a, has_function_privilege('anon','encheck_semaine_prototype_resoudre(uuid,uuid,date)','execute') b")
    expect(r).toEqual({ a: false, b: false })
  })
})

describe('reprise atomique expérimentale des anciens horaires', () => {
  const emp2 = '20000000-0000-0000-0000-000000000002'
  const emp3 = '20000000-0000-0000-0000-000000000003'
  const activer = async () => db.exec(`alter table employee_schedules enable trigger encheck_semaine_anciennes_affectations;
    alter table work_schedules enable trigger encheck_semaine_anciens_modeles;
    alter table employee_schedules enable trigger encheck_semaine_anciennes_affectations_truncate;
    alter table work_schedules enable trigger encheck_semaine_anciens_modeles_truncate;
    alter table employees enable trigger encheck_semaine_personnes_truncate;
    alter table employees enable trigger encheck_semaine_garde_transfert;
    alter table employees enable trigger encheck_semaine_garde_suppression;`)
  const init = async () => {
    await db.query("update work_schedules set is_default=true,start_time='08:00',end_time='17:00',work_days=array[1,2,3,4,5],has_break=true,break_start='12:00',break_end='13:00' where id=$1", [modele])
    await db.query('insert into employees values($1,$3,true),($2,$3,true)', [emp2,emp3,ent])
    await db.query("insert into employee_schedules(employee_id,schedule_id,is_active,use_custom_hours) values($1,$2,true,false)", [emp2,modele])
    await db.query("insert into employee_schedules(employee_id,is_active,use_custom_hours,custom_start_time,custom_end_time,custom_work_days,custom_has_break) values($1,true,true,'09:00','18:00',array[1,3],false)", [emp3])
  }
  const reprise = () => db.query('select encheck_semaine_reprendre_ancienne($1,$2) r', [ent,lundi])
  const refus = async regex => {
    await db.exec('savepoint reprise_refusee')
    await expect(reprise()).rejects.toThrow(regex)
    await db.exec('rollback to savepoint reprise_refusee; release savepoint reprise_refusee')
  }
  it('reprend modèle, général et affectations sans réécrire le passé ni les anciennes tables', async () => {
    await init()
    await refus(/anciennes écritures/)
    await activer()
    const resultat = await reprise()
    expect(resultat.rows[0].r).toEqual({ modeles: 1, personnes: 3, date_effet: lundi, general: true })
    const lire = async (personne, date) => (await db.query('select encheck_semaine_prototype_resoudre($1,$2,$3) r', [ent,personne,date])).rows[0].r
    expect(await lire(emp, lundi)).toMatchObject({ source: 'general', horaire: { debut: '08:00' } })
    expect(await lire(emp2, lundi)).toMatchObject({ source: 'modele', horaire: { debut: '08:00' } })
    expect(await lire(emp3, lundi)).toMatchObject({ source: 'personnel', horaire: { debut: '09:00' } })
    expect(await lire(emp3, mardi)).toMatchObject({ etat: 'repos' })
    expect(await lire(emp, veille)).toEqual({ etat: 'inconnu' })
    expect((await db.query('select count(*)::int n from employee_schedules')).rows[0].n).toBe(2)
    await refus(/décisions versionnées/)
    const droits = await db.query("select has_function_privilege('authenticated','encheck_semaine_reprendre_ancienne(uuid,date)','execute') a, has_function_privilege('anon','encheck_semaine_reprendre_ancienne(uuid,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('choisit la source à la date de bascule sans fabriquer un passé ou combler un trou', async () => {
    await init()
    const source = async (entreprise, personne, jour) => (await db.query('select encheck_semaine_source_prototype($1,$2,$3) r', [entreprise,personne,jour])).rows[0].r
    expect(await source(ent,emp,lundi)).toEqual({ systeme: 'ancien' })
    await activer(); await reprise()
    expect(await source(ent,emp,veille)).toEqual({ systeme: 'ancien' })
    expect(await source(ent,emp,lundi)).toMatchObject({ systeme: 'versionne', horaire: { etat: 'connu', source: 'general' } })
    const nouvelEmploye = '20000000-0000-0000-0000-000000000006'
    await db.query('insert into employees values($1,$2,true)', [nouvelEmploye,ent])
    expect(await source(ent,nouvelEmploye,lundi)).toMatchObject({ systeme: 'versionne', horaire: { etat: 'inconnu' } })
    expect(await source(autre,emp,lundi)).toEqual({ systeme: 'indisponible' })
    const droits = await db.query("select has_function_privilege('authenticated','encheck_semaine_source_prototype(uuid,uuid,date)','execute') a, has_function_privilege('anon','encheck_semaine_source_prototype(uuid,uuid,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('charge une grille groupée sans divulguer ni accepter une personne d’une autre entreprise', async () => {
    await init(); await activer(); await reprise()
    const client = { rpc: async (_nom, a) => {
      await db.exec('savepoint grille_appel')
      try {
        const { rows } = await db.query('select encheck_semaine_transition_grille_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employees,a.p_debut,a.p_fin])
        await db.exec('release savepoint grille_appel')
        return { data: rows[0].r, error: null }
      } catch {
        await db.exec('rollback to savepoint grille_appel; release savepoint grille_appel')
        return { data: null, error: true }
      }
    } }
    const cible = { enterpriseId: ent, employeeIds: [emp3,emp2,emp], debut: lundi, fin: mardi }
    const resultat = await chargerTransitionsGrille(client,cible)
    expect(Object.keys(resultat)).toEqual([emp3,emp2,emp])
    expect(resultat[emp3].jours[lundi]).toMatchObject({ systeme: 'versionne', horaire: { source: 'personnel', plan: { start_time: '09:00' } } })
    expect(resultat[emp2].jours[lundi]).toMatchObject({ systeme: 'versionne', horaire: { source: 'modele' } })
    expect(resultat[emp].jours[lundi]).toMatchObject({ systeme: 'versionne', horaire: { source: 'general' } })
    await expect(chargerTransitionsGrille(client, { ...cible, employeeIds: [emp,autre] })).rejects.toThrow('Planning indisponible')
    await db.exec('savepoint grille_refus')
    await expect(db.query('select encheck_semaine_transition_grille_admin($1,$2,$3,$4)', [ent,[emp,emp],lundi,mardi])).rejects.toThrow(/invalides/)
    await db.exec('rollback to savepoint grille_refus; release savepoint grille_refus')
    const droits = await db.query("select has_function_privilege('authenticated','encheck_semaine_transition_grille_admin(uuid,uuid[],date,date)','execute') a, has_function_privilege('anon','encheck_semaine_transition_grille_admin(uuid,uuid[],date,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('transmet la même coupure à l’admin, au salarié et à la borne autorisée', async () => {
    await init(); await activer(); await reprise()
    const jourAvant = (await db.query('select ($1::date-1)::text r', [lundi])).rows[0].r
    const client = { rpc: async (nom, a) => {
      await db.exec('savepoint transition_appel')
      try {
        let r
        if (nom === 'encheck_semaine_transition_periode_admin') r = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
        else if (nom === 'encheck_semaine_transition_periode_salarie') r = await db.query('select encheck_semaine_transition_periode_salarie($1,$2,$3) r', [a.p_jeton,a.p_debut,a.p_fin])
        else if (nom === 'encheck_semaine_transition_periode_borne') r = await db.query('select encheck_semaine_transition_periode_borne($1,$2,$3,$4) r', [a.p_jeton,a.p_employee,a.p_debut,a.p_fin])
        else throw new Error('RPC inattendue')
        await db.exec('release savepoint transition_appel')
        return { data: r.rows[0].r, error: null }
      } catch {
        await db.exec('rollback to savepoint transition_appel; release savepoint transition_appel')
        return { data: null, error: true }
      }
    } }
    const periode = { debut: jourAvant, fin: mardi }
    const admin = await chargerTransitionAdmin(client, { ...periode, enterpriseId: ent, employeeId: emp })
    const salarie = await chargerTransitionSalarie(client, { ...periode, jeton: 'salarie-valide' })
    const borne = await chargerTransitionBorne(client, { ...periode, jeton: 'borne-valide', employeeId: emp })
    expect(admin).toEqual(salarie); expect(admin).toEqual(borne)
    expect(admin.jours[jourAvant]).toEqual({ systeme: 'ancien' })
    expect(admin.jours[lundi]).toMatchObject({ systeme: 'versionne', horaire: { etat: 'connu', source: 'general', plan: { start_time: '08:00' } } })
    const cellule = horaireCelluleTransition({ employee: { id: emp, enterprise_id: ent }, date: lundi, modeles: [] }, admin.jours[lundi])
    expect(cellule).toMatchObject({ etat: 'horaire', shift: { start_time: '08:00', end_time: '17:00', versionne: true } })
    await expect(chargerTransitionSalarie(client, { ...periode, jeton: 'invalide' })).rejects.toThrow('Session indisponible')
    await expect(chargerTransitionBorne(client, { ...periode, jeton: 'borne-valide', employeeId: '20000000-0000-0000-0000-000000000099' })).rejects.toThrow('Session indisponible')
    await expect(chargerTransitionAdmin(client, { ...periode, enterpriseId: autre, employeeId: emp })).rejects.toThrow('Planning indisponible')
    const droits = await db.query("select has_function_privilege('authenticated','encheck_semaine_transition_periode_admin(uuid,uuid,date,date)','execute') a, has_function_privilege('anon','encheck_semaine_transition_periode_salarie(text,date,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('protège une entreprise reprise sans bloquer les autres et refuse les déplacements de périmètre', async () => {
    await db.exec('alter table employee_schedules add constraint test_employee_fk foreign key(employee_id) references employees(id) on delete cascade')
    await init()
    const ancien = '20000000-0000-0000-0000-000000000005'
    const modeleAutre = '30000000-0000-0000-0000-000000000005'
    await db.query('insert into employees values($1,$2,true)', [ancien,autre])
    await db.query('insert into work_schedules(id,enterprise_id,is_active) values($1,$2,true)', [modeleAutre,autre])
    await db.query('insert into employee_schedules(employee_id,schedule_id,is_active,use_custom_hours) values($1,$2,true,false)', [ancien,modeleAutre])
    await activer(); await reprise()
    const transition = await db.query('select enterprise_id,effet_le::text from encheck_semaine_transition_prototype')
    expect(transition.rows).toEqual([{ enterprise_id: ent, effet_le: lundi }])
    await db.exec('savepoint transition_immuable')
    await expect(db.query('delete from encheck_semaine_transition_prototype where enterprise_id=$1', [ent])).rejects.toThrow('Version immuable')
    await db.exec('rollback to savepoint transition_immuable; release savepoint transition_immuable')
    const privil = await db.query("select has_table_privilege('authenticated','encheck_semaine_transition_prototype','select') a, has_table_privilege('anon','encheck_semaine_transition_prototype','insert') b")
    expect(privil.rows[0]).toEqual({ a: false, b: false })
    const interdit = async (sql, params = []) => {
      await db.exec('savepoint autre_perimetre')
      await expect(db.query(sql,params)).rejects.toThrow(/parcours versionné|parcours historisé/)
      await db.exec('rollback to savepoint autre_perimetre; release savepoint autre_perimetre')
    }
    await interdit('update employee_schedules set employee_id=$1 where employee_id=$2', [emp3,ancien])
    await interdit('update employee_schedules set employee_id=$1 where employee_id=$2', [ancien,emp3])
    await interdit('update work_schedules set enterprise_id=$1 where id=$2', [ent,modeleAutre])
    await interdit('update work_schedules set enterprise_id=$1 where id=$2', [autre,modele])
    await interdit('update employees set enterprise_id=$1 where id=$2', [ent,ancien])
    await interdit('truncate employee_schedules')
    await interdit('truncate employees cascade')
    await db.query('update employee_schedules set schedule_id=null where employee_id=$1', [ancien])
    await db.query('update work_schedules set is_active=false where id=$1', [modeleAutre])
    await db.query('delete from employees where id=$1', [ancien])
    expect((await db.query('select count(*)::int n from employee_schedules where employee_id=$1', [ancien])).rows[0].n).toBe(0)
  })
  it('partage une correction future entre éditeur, lecture de période et pause salarié', async () => {
    await init(); await activer(); await reprise()
    const client = { rpc: async (nom, args) => {
      if (nom === 'encheck_semaine_prototype_editeur') {
        const { rows } = await db.query('select encheck_semaine_prototype_editeur($1,$2) r', [args.p_enterprise,args.p_employee])
        return { data: rows[0].r, error: null }
      }
      const { rows } = await db.query('select encheck_semaine_prototype_ecrire($1,$2,$3,$4,$5,$6,$7,$8) r', [args.p_enterprise,args.p_employee,args.p_effet,args.p_portee,args.p_mode,args.p_jours,args.p_attendu,args.p_modele])
      return { data: rows[0].r, error: null }
    } }
    const cible = { enterpriseId: ent, employeeId: emp }
    const avant = await chargerEditeurSemaine(client, cible)
    expect(avant.version.mode).toBe('herite')
    const modification = semaine()
    modification[0] = { ...modification[0], debut: '09:00', fin: '18:00', pause: false, pauseDebut: null, pauseFin: null }
    await enregistrerSemaine(client, { ...cible, effet: lundi, jours: modification, version: avant.version.id })
    const period = await db.query('select encheck_semaine_prototype_periode_admin($1,$2,$3,$3) r', [ent,emp,lundi])
    expect(period.rows[0].r.jours[0].horaire).toMatchObject({ source: 'personnel', horaire: { debut: '09:00', pause: false } })
    const pointage = await db.query('select encheck_semaine_pause_salarie($1,$2) r', ['salarie-valide',lundi])
    expect(pointage.rows[0].r).toEqual({ ok: true, trouvee: false, etat: 'sans_pause', source: 'personnel' })
    expect(await resoudre(veille)).toEqual({ etat: 'inconnu' })
    const autre = await db.query('select encheck_semaine_prototype_resoudre($1,$2,$3) r', [ent,emp2,lundi])
    expect(autre.rows[0].r).toMatchObject({ source: 'modele', horaire: { debut: '08:00' } })
  })
  it('annule toute la reprise si une affectation est incomplète', async () => {
    await init()
    await db.query('update employee_schedules set custom_start_time=null where employee_id=$1', [emp3])
    await activer()
    await refus(/Affectation ancienne incomplète/)
    expect((await db.query('select count(*)::int n from encheck_modele_semaine_prototype')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from encheck_semaine_prototype')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from encheck_semaine_transition_prototype')).rows[0].n).toBe(0)
  })
  it('préserve l’inconnu quand aucun planning général n’est défini', async () => {
    await init()
    await db.query('update work_schedules set is_default=false where id=$1', [modele])
    await activer()
    const resultat = await reprise()
    expect(resultat.rows[0].r.general).toBe(false)
    expect(await resoudre(lundi)).toEqual({ etat: 'inconnu' })
    const modeleConnu = await db.query('select encheck_semaine_prototype_resoudre($1,$2,$3) r', [ent,emp2,lundi])
    expect(modeleConnu.rows[0].r).toMatchObject({ etat: 'connu', source: 'modele' })
  })
  it('refuse une affectation vers un modèle étranger et annule toute la reprise', async () => {
    await init()
    const etranger = '30000000-0000-0000-0000-000000000002'
    await db.query('insert into work_schedules(id,enterprise_id,is_active) values($1,$2,true)', [etranger,autre])
    await db.query('update employee_schedules set schedule_id=$1 where employee_id=$2', [etranger,emp2])
    await activer()
    await refus(/Modèle affecté indisponible/)
    expect((await db.query('select count(*)::int n from encheck_semaine_prototype')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from encheck_modele_semaine_prototype')).rows[0].n).toBe(0)
  })
  it('versionne les paramètres repris et les conserve lors des corrections de semaine', async () => {
    await init()
    // Teste aussi un schéma futur comportant une tolérance individuelle.
    await db.exec('alter table employee_schedules add column custom_late_tolerance_minutes integer')
    await db.query("update work_schedules set late_tolerance_minutes=15, bascule='04:05:30' where id=$1", [modele])
    await db.query("update employee_schedules set custom_bascule='03:00', custom_late_tolerance_minutes=7 where employee_id=$1", [emp3])
    await activer(); await reprise()
    const parametres = async (personne, jour) => (await db.query('select encheck_semaine_prototype_parametres($1,$2,$3) r', [ent,personne,jour])).rows[0].r
    expect(await parametres(emp,veille)).toEqual({ etat: 'inconnu' })
    expect(await parametres(emp,lundi)).toEqual({ etat: 'connu', source: 'general', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(await parametres(emp2,lundi)).toEqual({ etat: 'connu', source: 'modele', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(await parametres(emp3,lundi)).toEqual({ etat: 'connu', source: 'personnel', bascule: '03:00:00', tolerance_minutes: 7 })
    const client = { rpc: async (_nom, args) => {
      const { rows } = await db.query('select encheck_semaine_prototype_periode_admin($1,$2,$3,$4) r', [args.p_enterprise,args.p_employee,args.p_debut,args.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const lecture = await chargerSemaineAdmin(client, { enterpriseId: ent, employeeId: emp2, debut: lundi, fin: mardi })
    expect(lecture.parametresParJour[lundi]).toEqual({ etat: 'connu', source: 'modele', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(analyserParametresPointage(lecture, { debut: lundi, fin: mardi })).toEqual({ etat: 'incompatible', raison: 'precision_bascule', joursIncompatibles: [lundi,mardi] })
    const version = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp3])).rows[0].id
    await ecrire(ent,emp3,mardi,'semaine','personnel',semaine(),version)
    expect(await parametres(emp3,lundi)).toMatchObject({ etat: 'connu', bascule: '03:00:00' })
    expect(await parametres(emp3,mardi)).toEqual({ etat: 'connu', source: 'personnel', bascule: '03:00:00', tolerance_minutes: 7 })
    const versionHeritee = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp])).rows[0].id
    await ecrire(ent,emp,mardi,'semaine','personnel',semaine(),versionHeritee)
    expect(await parametres(emp,lundi)).toMatchObject({ etat: 'connu', source: 'general' })
    expect(await parametres(emp,mardi)).toEqual({ etat: 'inconnu' })
    const versionModele = (await db.query('select id from encheck_modele_semaine_prototype where modele_id=$1', [modele])).rows[0].id
    await db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,$5)', [ent,modele,mardi,semaine(),versionModele])
    expect(await parametres(emp2,mardi)).toEqual({ etat: 'connu', source: 'modele', bascule: '04:05:30', tolerance_minutes: 15 })
    const droits = await db.query("select has_function_privilege('anon','encheck_semaine_prototype_parametres(uuid,uuid,date)','execute') a, has_function_privilege('authenticated','encheck_semaine_prototype_parametres(uuid,uuid,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('refuse un modèle daté au lieu de perdre une transition future', async () => {
    await init()
    await db.query('update work_schedules set valide_au=$1 where id=$2', [mardi,modele])
    await activer()
    await refus(/Modèle daté/)
    expect((await db.query('select count(*)::int n from encheck_modele_semaine_prototype')).rows[0].n).toBe(0)
  })
  it('refuse toute décision existante et une personne d’une autre entreprise', async () => {
    await init(); await ecrire(ent,emp,lundi,'semaine','personnel',semaine()); await activer()
    await refus(/décisions versionnées/)
    await db.exec('savepoint mauvais_scope')
    await expect(db.query('select encheck_semaine_reprendre_ancienne($1,$2)', [autre,lundi])).rejects.toThrow(/autorisée/)
    await db.exec('rollback to savepoint mauvais_scope; release savepoint mauvais_scope')
  })
})

describe('contrat d’autorisation réel avec dépendances de session simulées', () => {
  // Exécute la fonction de contrôle livrée dans la migration, au lieu de
  // remplacer toute la décision par un booléen. Les dépendances MFA/canal,
  // droits et identité restent des simulations : ce n'est pas une session réelle.
  const installerControle = async () => {
    await db.exec(`
      create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select current_setting('test.canal',true)='oui' $$;
      create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select current_setting('test.mfa',true)='oui' $$;
      create function public.admin_has_access_to_enterprise(p uuid) returns boolean language sql stable as $$ select p='${ent}'::uuid and current_setting('test.scope',true)='oui' $$;
      create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select nullif(current_setting('test.role',true),'')::uuid $$;
      create function public.encheck_custom_has_permission(m text,a text,p uuid) returns boolean language sql stable as $$ select m='planning' and p='${ent}'::uuid and current_setting('test.perm_'||a,true)='oui' $$;
      select set_config('test.canal','oui',true),set_config('test.mfa','oui',true),set_config('test.scope','oui',true),set_config('test.role','${emp}',true),set_config('test.perm_read','oui',true),set_config('test.perm_create','oui',true),set_config('test.perm_update','oui',true);
    `)
    const migration = readFileSync('supabase/migrations/20261215234304_fiche_planning_modales.sql', 'utf8')
    const definition = migration.split('begin;')[1].split('revoke all on function public.encheck_fiche_planning_autorise')[0]
    await db.exec(definition)
  }
  const lire = () => db.query('select encheck_semaine_prototype_editeur($1,$2) r', [ent,emp])
  const lectureRefusee = async () => {
    await db.exec('savepoint lecture_refusee')
    await expect(lire()).rejects.toThrow(/indisponible/)
    await db.exec('rollback to savepoint lecture_refusee; release savepoint lecture_refusee')
  }
  it('applique identité, canal, MFA, entreprise, module et droit de lecture', async () => {
    await installerControle()
    expect((await lire()).rows[0].r.version).toBeNull()
    for (const cle of ['test.canal', 'test.mfa', 'test.scope', 'test.perm_read']) {
      await db.query('select set_config($1,$2,true)', [cle,'non'])
      await lectureRefusee()
      await db.query('select set_config($1,$2,true)', [cle,'oui'])
    }
    await db.exec("select set_config('test.acteur','',true)")
    await lectureRefusee()
    await db.query("select set_config('test.acteur',$1,true)", [emp])
    await db.query('update enterprises set module_planning=false where id=$1', [ent])
    await lectureRefusee()
  })
  it('ne confond pas lecture permise avec création ou modification autorisée', async () => {
    await installerControle()
    await db.exec("select set_config('test.perm_create','non',true)")
    expect((await lire()).rows[0].r.version).toBeNull()
    await expect(ecrire(ent,emp,lundi,'semaine','personnel',semaine())).rejects.toThrow(/refusé/)
    await db.exec("select set_config('test.perm_create','oui',true); select set_config('test.perm_update','non',true)")
    await expect(ecrire(ent,emp,lundi,'semaine','personnel',semaine())).rejects.toThrow(/refusé/)
    await db.exec("select set_config('test.perm_update','oui',true)")
    await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    expect((await lire()).rows[0].r.version.mode).toBe('personnel')
    expect((await db.query('select count(*)::int n from encheck_semaine_prototype')).rows[0].n).toBe(1)
  })
})
