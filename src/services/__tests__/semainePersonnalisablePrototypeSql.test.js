import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { preparerSemaine, semaineVide } from '../../components/planning/preparation/semaine'
import { chargerEditeurSemaine, enregistrerSemaine, chargerException, enregistrerException, annulerException } from '../../../supabase/preparations/horaires/editeurSemaine'
import { chargerSemaineAdmin, chargerTransitionAdmin, chargerTransitionSalarie, chargerTransitionBorne, chargerTransitionsGrille } from '../../../supabase/preparations/horaires/semainesVersions'
import { analyserParametresPointage } from '../../../supabase/preparations/horaires/parametresCalcul'
import { preparerContexteCalculTransition } from '../../../supabase/preparations/horaires/contexteCalculTransition'
import { verifierConcordanceSession } from '../../../supabase/preparations/horaires/revisionsTransition'
import { jourEntreeTransition } from '../../../supabase/preparations/horaires/jourTravailTransition'
import { __internal } from '../hoursCalculator'
import { horaireCelluleTransition } from '../../lib/horaireCellulePlanning'
import { optionsPointagesTransition } from '../../components/planning/preparation/optionsPointagesTransition'
import { chargerLecturesPointagesTransition, calculerPointagesTransition } from '../../components/planning/preparation/pointagesTransition'
import { horairePointagesTransition } from '../../components/planning/preparation/horairePointagesTransition'
import { simulerPaieDepuisSnapshot } from '../../../supabase/preparations/horaires/simulationPaieSnapshot'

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
    create table attendances(enterprise_id uuid, employee_id uuid, check_time timestamptz, check_type text, anomalie text, is_auto_closed boolean, estimation_remplacee_le timestamptz);
    create function encheck_seuil(uuid,text,numeric) returns numeric language sql stable as $$ select $3 $$;
    create table work_schedules(id uuid primary key, enterprise_id uuid, is_active boolean, is_default boolean, valide_du date, valide_au date, start_time time, end_time time, work_days integer[], has_break boolean, break_start time, break_end time, bascule time, late_tolerance_minutes integer);
    create table employee_schedules(employee_id uuid primary key, schedule_id uuid, is_active boolean, use_custom_hours boolean, custom_start_time time, custom_end_time time, custom_work_days integer[], custom_has_break boolean, custom_break_start time, custom_break_end time, custom_bascule time);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.acteur',true),'')::uuid $$;
    create function encheck_fiche_planning_autorise(p_enterprise uuid,p_action text) returns boolean language sql stable as $$ select p_enterprise='${ent}'::uuid and current_setting('test.permission',true)='oui' and exists(select 1 from enterprises e where e.id=p_enterprise and e.module_planning is true) $$;
    create function encheck_employe_profil(t text) returns jsonb language sql stable as $$ select case when t='salarie-valide' then jsonb_build_object('ok',true,'employee',jsonb_build_object('id','${emp}','enterprise_id','${ent}')) else jsonb_build_object('ok',false) end $$;
    create function encheck_borne_scope(t text) returns jsonb language sql stable as $$ select case when t='borne-valide' then jsonb_build_object('ok',true,'enterprise_id','${ent}') else jsonb_build_object('ok',false) end $$;
    create function encheck_pause_prevue(uuid,uuid,date) returns jsonb language plpgsql stable as $$
    begin
      if current_setting('test.pause_ancienne',true)='erreur' then raise exception 'lecture échouée'; end if;
      if current_setting('test.pause_ancienne',true)='absence' then return '{"trouvee":false}'::jsonb; end if;
      if current_setting('test.pause_ancienne',true)='divergente' then return jsonb_build_object('trouvee',true,'jour',$3); end if;
      return '{"trouvee":true,"source":"custom","debut":"12:00","fin":"13:00","minutes":60}'::jsonb;
    end $$;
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
  await db.exec(readFileSync('supabase/preparations/horaires/20261221170000_semaine_transition_pause.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221180000_semaine_pause_instant.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221190000_semaine_pause_session.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221200000_semaine_pause_ancienne_observation.sql','utf8'))
  await db.exec(readFileSync('supabase/preparations/horaires/20261221210000_semaine_observation_jetons.sql','utf8'))
  await db.exec(readFileSync('supabase/migrations/20261217220000_semaine_conserver_parametres.sql','utf8'))
  await db.exec(readFileSync('supabase/migrations/20261217230000_semaine_retour_general.sql','utf8'))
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
    const generalLundi = await resoudre(lundi), generalMardi = await resoudre(mardi)
    expect(generalLundi).toMatchObject({ etat: 'connu', source: 'general', horaire: { debut: '08:00' }, revision: { type: 'semaine', id: expect.any(String) } })
    expect(generalMardi).toMatchObject({ etat: 'connu', source: 'general', horaire: { debut: '09:00' } })
    expect(generalMardi.revision).toEqual(generalLundi.revision)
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
    expect(await resoudre(lundi)).toMatchObject({ source: 'modele', horaire: { debut: '08:00' }, revision: { type: 'modele', id: String(initial.rows[0].id) } })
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
  it('revient au planning général seulement si un horaire général existe et que la version est à jour', async () => {
    const personnelle = await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    const reprendre = attendu => db.query('select encheck_semaine_reprendre_general($1,$2,$3,$4) id',[ent,emp,mardi,attendu])
    await db.exec('savepoint sans_general')
    await expect(reprendre(personnelle.rows[0].id)).rejects.toThrow(/Aucun horaire général/)
    await db.exec('rollback to savepoint sans_general; release savepoint sans_general')
    await ecrire(ent,null,lundi,'semaine','general',semaine())
    await db.exec('savepoint version_perimee')
    await expect(reprendre('99999')).rejects.toThrow(/changé/)
    await db.exec('rollback to savepoint version_perimee; release savepoint version_perimee')
    await reprendre(personnelle.rows[0].id)
    expect(await resoudre(lundi)).toMatchObject({ source: 'personnel' })
    expect(await resoudre(mardi)).toMatchObject({ source: 'general' })
    const droits = (await db.query("select has_function_privilege('anon','encheck_semaine_reprendre_general(uuid,uuid,date,bigint)','execute') a, has_function_privilege('authenticated','encheck_semaine_reprendre_general(uuid,uuid,date,bigint)','execute') b")).rows[0]
    expect(droits).toEqual({ a: false, b: false })
  })
  it('refuse le retour au général si le module ou les droits Planning sont absents', async () => {
    const personnelle = await ecrire(ent,emp,lundi,'semaine','personnel',semaine())
    await ecrire(ent,null,lundi,'semaine','general',semaine())
    const reprendre = () => db.query('select encheck_semaine_reprendre_general($1,$2,$3,$4)',[ent,emp,mardi,personnelle.rows[0].id])
    await db.query('update enterprises set module_planning=false where id=$1',[ent])
    await db.exec('savepoint module_ferme')
    await expect(reprendre()).rejects.toThrow(/Planning indisponible/)
    await db.exec('rollback to savepoint module_ferme; release savepoint module_ferme')
    await db.query('update enterprises set module_planning=true where id=$1',[ent])
    await db.exec("select set_config('test.permission','non',true); savepoint droit_refuse")
    await expect(reprendre()).rejects.toThrow(/Planning indisponible/)
    await db.exec('rollback to savepoint droit_refuse; release savepoint droit_refuse')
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
  it('aiguille la pause salarié et borne autour de la coupure sans repli implicite', async () => {
    const salarie = async (jeton, jour) => (await db.query('select encheck_semaine_transition_pause_salarie($1,$2) r', [jeton,jour])).rows[0].r
    const borne = async (jeton, personne, jour) => (await db.query('select encheck_semaine_transition_pause_borne($1,$2,$3) r', [jeton,personne,jour])).rows[0].r
    expect(await salarie('salarie-valide', lundi)).toEqual({ ok: true, systeme: 'ancien' })
    expect(await salarie('invalide', lundi)).toEqual({ ok: false })
    expect(await borne('invalide', emp, lundi)).toEqual({ ok: false })
    expect(await borne('borne-valide', autre, lundi)).toEqual({ ok: false })
    await init(); await activer(); await reprise()
    expect(await salarie('salarie-valide', veille)).toEqual({ ok: true, systeme: 'ancien' })
    expect(await borne('borne-valide', emp, veille)).toEqual({ ok: true, systeme: 'ancien' })
    const prevue = { ok: true, systeme: 'versionne', trouvee: true, etat: 'prevue', source: 'general', minutes: 60, debut: '12:00', fin: '13:00' }
    expect(await salarie('salarie-valide', lundi)).toMatchObject(prevue)
    expect(await borne('borne-valide', emp, lundi)).toMatchObject(prevue)
    expect(await borne('borne-valide', emp3, mardi)).toMatchObject({ ok: true, systeme: 'versionne', trouvee: false, etat: 'repos', source: 'personnel' })
    const sans = semaine(); sans[0] = { ...sans[0], pause: false, pauseDebut: null, pauseFin: null }
    await ecrire(ent,emp,lundi,'jour','personnel',sans)
    expect(await salarie('salarie-valide', lundi)).toMatchObject({ ok: true, systeme: 'versionne', trouvee: false, etat: 'sans_pause', source: 'exception' })
    const nuit = semaine(); nuit[1] = { ...nuit[1], debut: '22:00', fin: '06:00', pause: true, pauseDebut: '23:30', pauseFin: '00:30' }
    await ecrire(ent,emp,mardi,'jour','personnel',nuit)
    expect(await borne('borne-valide', emp, mardi)).toMatchObject({ ok: true, systeme: 'versionne', trouvee: true, etat: 'prevue', source: 'exception', minutes: 60, debut: '23:30', fin: '00:30' })
    // La RPC lit strictement la date demandée : à 00:30 le jour civil
    // suivant, envoyer mercredi au lieu de mardi donnerait une autre pause.
    const mercredi = (await db.query('select ($1::date + 1)::text j', [mardi])).rows[0].j
    expect(await borne('borne-valide', emp, mercredi)).toMatchObject({ ok: true, systeme: 'versionne', trouvee: true, etat: 'prevue', source: 'general', minutes: 60, debut: '12:00', fin: '13:00' })
    const nouveau = '20000000-0000-0000-0000-000000000006'
    await db.query('insert into employees values($1,$2,true)', [nouveau,ent])
    expect(await borne('borne-valide', nouveau, lundi)).toMatchObject({ ok: true, systeme: 'versionne', trouvee: false, etat: 'inconnu' })
    await db.query('update enterprises set module_planning=false where id=$1', [ent])
    expect(await salarie('salarie-valide', lundi)).toEqual({ ok: true, etat: 'desactive' })
    await db.query('update employees set is_active=false where id=$1', [emp])
    expect(await salarie('salarie-valide', lundi)).toEqual({ ok: false })
    const droits = await db.query(`select
      has_function_privilege('anon','encheck_semaine_transition_pause_salarie(text,date)','execute') a,
      has_function_privilege('authenticated','encheck_semaine_transition_pause_salarie(text,date)','execute') b,
      has_function_privilege('anon','encheck_semaine_transition_pause_borne(text,uuid,date)','execute') c,
      has_function_privilege('authenticated','encheck_semaine_transition_pause_borne(text,uuid,date)','execute') d,
      has_function_privilege('anon','encheck_semaine_transition_pause_depuis(jsonb)','execute') e`)
    expect(droits.rows[0]).toEqual({ a: false, b: false, c: false, d: false, e: false })
  })
  it('résout la pause à un instant avec deux bascules connues, sans inventer de jour', async () => {
    const salarie = async (jeton, jour, heure) => (await db.query("select encheck_semaine_pause_instant_salarie($1,($2::date+$3::time) at time zone 'UTC') r", [jeton,jour,heure])).rows[0].r
    const borne = async (jeton, personne, jour, heure) => (await db.query("select encheck_semaine_pause_instant_borne($1,$2,($3::date+$4::time) at time zone 'UTC') r", [jeton,personne,jour,heure])).rows[0].r
    expect(await salarie('invalide', lundi, '00:30')).toEqual({ ok: false })
    expect(await borne('borne-valide', autre, lundi, '00:30')).toEqual({ ok: false })
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    // Le jour de coupure et sa veille ne sont pas tous deux versionnés.
    expect(await salarie('salarie-valide', lundi, '00:30')).toEqual({ ok: true, etat: 'inconnu', raison: 'source_transition' })
    const nuit = semaine(); nuit[0] = { ...nuit[0], debut: '22:00', fin: '06:00', pause: true, pauseDebut: '23:30', pauseFin: '00:30' }
    await ecrire(ent,emp,lundi,'jour','personnel',nuit)
    const attendu = { ok: true, systeme: 'versionne', jour: lundi, etat: 'prevue', source: 'exception', trouvee: true, debut: '23:30', fin: '00:30', minutes: 60 }
    expect(await salarie('salarie-valide', mardi, '00:30')).toMatchObject(attendu)
    expect(await borne('borne-valide', emp, mardi, '03:59:59')).toMatchObject(attendu)
    expect(await salarie('salarie-valide', mardi, '04:00')).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi, etat: 'prevue', source: 'general', trouvee: true, debut: '12:00', fin: '13:00', minutes: 60 })
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const lecture = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: lundi, fin: mardi })
    for (const heure of ['00:30:00','03:59:59','04:00:00','05:30:00']) {
      const resolution = jourEntreeTransition({ instant: `${mardi}T${heure}Z`, fuseau: 'UTC', lecture })
      const coteSql = await salarie('salarie-valide', mardi, heure)
      expect(resolution).toMatchObject({ etat: 'connu', jour: coteSql.jour, revisionHoraire: coteSql.revision_horaire })
      expect(resolution.revisionsParametres[coteSql.jour]).toEqual(coteSql.revision_parametres)
      expect(__internal.cleJourDeTravail(new Date(`${mardi}T${heure}Z`), resolution.basculeMinutes, 'UTC')).toBe(coteSql.jour)
    }
    const versionHeritee = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp])).rows[0].id
    await ecrire(ent,emp,mardi,'semaine','personnel',semaine(),versionHeritee)
    expect(await salarie('salarie-valide', mardi, '00:30')).toMatchObject({ ok: true, systeme: 'versionne', jour: lundi, etat: 'prevue', source: 'exception' })
    await db.query('update enterprises set module_planning=false where id=$1', [ent])
    expect(await salarie('salarie-valide', mardi, '00:30')).toEqual({ ok: true, etat: 'desactive' })
    const droits = await db.query(`select
      has_function_privilege('anon','encheck_semaine_pause_instant_salarie(text,timestamptz)','execute') a,
      has_function_privilege('authenticated','encheck_semaine_pause_instant_salarie(text,timestamptz)','execute') b,
      has_function_privilege('anon','encheck_semaine_pause_instant_borne(text,uuid,timestamptz)','execute') c,
      has_function_privilege('authenticated','encheck_semaine_pause_instant_borne(text,uuid,timestamptz)','execute') d,
      has_function_privilege('anon','encheck_semaine_pause_instant_interne(uuid,uuid,timestamptz)','execute') e`)
    expect(droits.rows[0]).toEqual({ a: false, b: false, c: false, d: false, e: false })
  })
  it('rattache une entrée avant la bascule à la veille dans les trois moteurs versionnés', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,($3::date+time '03:00') at time zone 'UTC','in',null,false)", [ent,emp,mercredi])
    const pause = (await db.query("select encheck_semaine_pause_session_identifiee($1,$2,($3::date+time '03:30') at time zone 'UTC') r", [ent,emp,mercredi])).rows[0].r
    expect(pause).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi })
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const periode = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: mardi, fin: mercredi })
    const instantane = { enterpriseId: ent, employeeId: emp, jour: mardi, fuseau: 'UTC', lecture: periode.jours[mardi], periode }
    const file = { enLigne: true, etat: 'synchronise', enAttente: 0, instance: 'test', generation: 1 }
    expect(jourEntreeTransition({ instant: `${mercredi}T03:00:00Z`, fuseau: 'UTC', lecture: periode })).toMatchObject({ etat: 'connu', jour: mardi })
    expect(verifierConcordanceSession({ avant: instantane, apres: structuredClone(instantane), pause, fileAvant: file, fileApres: { ...file } })).toEqual({ etat: 'revisions_concordantes', session: 'non_verifiee' })
    const badges = [{ id: 'in', check_type: 'in', check_time: `${mercredi}T03:00:00Z` }]
    const options = optionsPointagesTransition({ actif: true, lecture: periode.jours[mardi], periode, fuseau: 'UTC', options: { referenceNow: `${mercredi}T03:30:00Z` } })
    expect(__internal.resoudrePointagesJournee(badges, mardi, options).firstIn.id).toBe('in')
    expect(__internal.resoudrePointagesJournee(badges, mercredi, options).firstIn).toBeNull()
  })
  it('relie le snapshot SQL protégé au calcul local de nuit sans produire de paie', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00',late_tolerance_minutes=15 where id=$1", [modele])
    await activer(); await reprise()
    await db.exec(`alter table attendances add column id uuid default gen_random_uuid();
      alter table enterprises add column country_code text default 'BJ';
      create table encheck_reglages_pointage(enterprise_id uuid,cle text,valeur jsonb,maj_le timestamptz);
      insert into encheck_reglages_pointage values
        (null,'appariement_heures','16',now()),(null,'garde_max_heures','22',now()),
        (null,'oubli_sortie_heures','12',now()),(null,'seuil_rebond_secondes','60',now());
      create table encheck_pays_config_versions(id uuid, country_code text, version text, effective_date date,
        tax_brackets jsonb, contributions jsonb, calculation_rules jsonb, currency text, source text, cree_le timestamptz);
      create table encheck_pauses(id uuid primary key, employee_id uuid, enterprise_id uuid, jour date, debut timestamptz, fin timestamptz, duree_minutes int, statut text, source text, motif text, anomalie text);
      create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
      create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
      create function admin_has_access_to_enterprise(e uuid) returns boolean language sql stable as $$ select e='${ent}'::uuid $$;
      create function encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
      create function encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select false $$;`)
    // Ces scripts sont exécutés dans la transaction de test déjà ouverte.
    for (const fichier of ['20261221230000_pointages_pauses_photographie.sql', '20261221233000_photographie_admin_garde.sql']) {
      await db.exec(readFileSync(`supabase/preparations/horaires/${fichier}`, 'utf8').replace(/^begin;\s*$/m, '').replace(/^commit;\s*$/m, ''))
    }
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type) values($1,$2,($3::date+time '22:00') at time zone 'UTC','in'),($1,$2,($4::date+time '05:00') at time zone 'UTC','out')", [ent,emp,mardi,mercredi])
    await db.query("insert into encheck_pauses values('40000000-0000-0000-0000-000000000001',$1,$2,$3,($3::date+time '01:00') at time zone 'UTC',($3::date+time '01:30') at time zone 'UTC',30,'reelle','pointee',null,null)", [emp,ent,mercredi])
    const snapshot = (await db.query('select encheck_calcul_snapshot_paie_privee($1,$2::uuid[],$3,$4) r', [ent,[emp],mardi,mercredi])).rows[0].r
    const simulation = await simulerPaieDepuisSnapshot({ snapshot, enterpriseId: ent, employeeIds: [emp], debut: mardi, fin: mercredi,
      referenceNow: `${mercredi}T10:00:00Z` })
    expect(simulation).toMatchObject({ usage: 'simulation_hors_paie', personnes: [{ employee_id: emp, jours: [
      { dateStr: mardi, totalWorkedSeconds: 23400, pausesDeduitesSecondes: 1800 }, { dateStr: mercredi, totalWorkedSeconds: 0 },
    ] }] })
    expect(simulation).not.toHaveProperty('montant')
  })
  it('aligne Planning, pause Pointage et calcul sur la date du début de la garde même après la bascule', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00',late_tolerance_minutes=15 where id=$1", [modele])
    await activer(); await reprise()
    const nuit = semaine(); nuit[1] = { ...nuit[1], debut: '22:00', fin: '06:00', pause: true, pauseDebut: '23:30', pauseFin: '00:30' }
    const exceptionNuit = await ecrire(ent,emp,mardi,'jour','personnel',nuit)
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,($3::date+time '22:00') at time zone 'UTC','in',null,false)", [ent,emp,mardi])
    const pause = async (personne = emp) => (await db.query("select encheck_semaine_pause_session_interne($1,$2,($3::date+time '05:00') at time zone 'UTC') r", [ent,personne,mercredi])).rows[0].r
    expect(await pause()).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi, source: 'exception', etat: 'prevue', debut: '23:30', fin: '00:30', minutes: 60 })
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const lecture = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: lundi, fin: mardi })
    expect(lecture.jours[mardi]).toMatchObject({ systeme: 'versionne', horaire: { source: 'exception', plan: { start_time: '22:00', break_start: '23:30' } } })
    const contexte = preparerContexteCalculTransition(lecture, null, { debut: mardi, fin: mardi })
    expect(__internal.computeExpectedForDay(mardi, contexte.plansParJour[mardi])).toBe(7 * 3600)
    const cellule = horaireCelluleTransition({ employee: { id: emp, enterprise_id: ent }, date: mardi, modeles: [] }, lecture.jours[mardi])
    expect(cellule).toMatchObject({ etat: 'horaire', shift: { start_time: '22:00', end_time: '06:00' } })
    const pauseLue = (await db.query("select encheck_semaine_pause_session_identifiee($1,$2,($3::date+time '05:00') at time zone 'UTC') r", [ent,emp,mercredi])).rows[0].r
    expect(pauseLue).toMatchObject({ ok: true, enterprise_id: ent, employee_id: emp, jour: mardi })
    expect(pauseLue.revision_horaire).toEqual(lecture.jours[mardi].horaire.revision)
    expect(pauseLue.revision_parametres).toEqual(lecture.jours[mardi].parametres.revision)
    expect(cellule.shift.revision).toEqual(pauseLue.revision_horaire)
    expect(contexte.revisionsParJour[mardi]).toEqual({ systeme: 'versionne', horaire: pauseLue.revision_horaire, parametres: pauseLue.revision_parametres })
    const clientGrille = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_grille_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employees,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const groupe = await chargerLecturesPointagesTransition(clientGrille, { personnes: [{ id: emp, enterprise_id: ent }], debut: mardi, fin: mardi })
    const horairePage = horairePointagesTransition({ employee: { id: emp, enterprise_id: ent }, date: mardi, lecture: groupe[emp].jours[mardi] })
    expect(horairePage).toMatchObject({ startTime: cellule.shift.start_time, endTime: cellule.shift.end_time, breakStart: pauseLue.debut, breakEnd: pauseLue.fin })
    // Dans ce scénario, aucune pause réelle n'est fournie au calcul des
    // badges. La pause prévue renvoyée par le serveur n'est pas à déduire.
    const optionsPage = { referenceNow: `${mercredi}T05:00:00Z`, enableAutoClose: true, pauses: [], pausesCompletes: true }
    const pointagePage = calculerPointagesTransition({ raw: [{ id: 'in', check_type: 'in', check_time: `${mardi}T22:00:00Z` }], date: mardi, periode: groupe[emp], fuseau: 'UTC', options: optionsPage })
    expect(pointagePage.firstIn.id).toBe('in')
    expect(pointagePage.lastOut).toBeNull()
    expect(pauseLue.revision_horaire).toMatchObject({ type: 'exception', id: expect.stringMatching(/^[1-9]\d*$/) })
    const instantane = { enterpriseId: ent, employeeId: emp, jour: mardi, fuseau: 'UTC', lecture: lecture.jours[mardi], periode: lecture }
    const file = { enLigne: true, etat: 'synchronise', enAttente: 0, instance: 'test', generation: 1 }
    const controle = { avant: instantane, apres: structuredClone(instantane), pause: pauseLue, fileAvant: file, fileApres: { ...file } }
    expect(verifierConcordanceSession(controle)).toEqual({ etat: 'revisions_concordantes', session: 'non_verifiee' })
    expect(verifierConcordanceSession({ ...controle, fileApres: { ...file, generation: 2 } })).toEqual({ etat: 'inconnu', raison: 'synchronisation' })
    const corrigee = structuredClone(nuit); corrigee[1].pauseDebut = '23:00'
    await ecrire(ent,emp,mardi,'jour','personnel',corrigee,exceptionNuit.rows[0].id)
    const nouvelleLecture = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: mardi, fin: mardi })
    expect(verifierConcordanceSession({ ...controle, apres: { ...instantane, lecture: nouvelleLecture.jours[mardi] } })).toEqual({ etat: 'inconnu', raison: 'revision_differente' })
    expect(await pause(autre)).toEqual({ ok: false })
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,($3::date+time '23:00') at time zone 'UTC','in',null,false)", [ent,emp,mardi])
    expect(await pause()).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi, source: 'exception', etat: 'prevue' })
    await db.query('delete from attendances')
    expect(await pause()).toEqual({ ok: true, etat: 'inconnu', raison: 'session_indisponible' })
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,($3::date+time '21:59') at time zone 'UTC','out',null,false),($1,$2,($3::date+time '22:00') at time zone 'UTC','in',null,false)", [ent,emp,mardi])
    const paireIncomplete = await pause()
    expect(paireIncomplete).toEqual({ ok: true, etat: 'inconnu', raison: 'paire_incomplete' })
    expect(verifierConcordanceSession({ ...controle, pause: paireIncomplete })).toEqual({ etat: 'inconnu', raison: 'pause_indisponible' })
    await db.query("delete from attendances where check_type='out'")
    await db.query("update attendances set anomalie='suspect' where employee_id=$1", [emp])
    expect(await pause()).toEqual({ ok: true, etat: 'inconnu', raison: 'session_ambigue' })
    const droits = await db.query(`select
      has_function_privilege('anon','encheck_semaine_pause_session_salarie(text)','execute') a,
      has_function_privilege('authenticated','encheck_semaine_pause_session_salarie(text)','execute') b,
      has_function_privilege('anon','encheck_semaine_pause_session_borne(text,uuid)','execute') c,
      has_function_privilege('authenticated','encheck_semaine_pause_session_borne(text,uuid)','execute') d,
      has_function_privilege('anon','encheck_semaine_pause_session_interne(uuid,uuid,timestamptz)','execute') e,
      has_function_privilege('authenticated','encheck_semaine_pause_session_interne(uuid,uuid,timestamptz)','execute') f`)
    expect(droits.rows[0]).toEqual({ a: false, b: false, c: false, d: false, e: false, f: false })
  })
  it('aiguille une session ancienne seulement lorsque les deux jours possibles sont anciens', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    const veilleCoupure = (await db.query('select ($1::date-1)::text jour', [lundi])).rows[0].jour
    const entree = `${veilleCoupure}T22:00:00Z`
    const lire = async instant => (await db.query('select encheck_semaine_pause_session_identifiee($1,$2,$3) r', [ent,emp,instant])).rows[0].r
    const badge = async (instant, type) => db.query(
      'insert into attendances (enterprise_id,employee_id,check_time,check_type) values($1,$2,$3,$4)', [ent,emp,instant,type])
    await badge(entree, 'in')
    // Même sans marqueur, c'est un simple aiguillage : aucune pause ni jour.
    let resultat = await lire(`${lundi}T01:00:00Z`)
    expect(resultat).toMatchObject({ ok: true, systeme: 'ancien', enterprise_id: ent, employee_id: emp })
    expect(new Date(resultat.entree).toISOString()).toBe(new Date(entree).toISOString())
    expect(resultat).not.toHaveProperty('jour')
    expect(resultat).not.toHaveProperty('trouvee')
    await activer(); await reprise()
    // L'entrée ancienne reste ancienne même si la session traverse la coupure.
    resultat = await lire(`${lundi}T01:00:00Z`)
    expect(resultat).toMatchObject({ ok: true, systeme: 'ancien' })
    await badge(`${veilleCoupure}T23:00:00Z`, 'in')
    expect(await lire(`${lundi}T01:00:00Z`)).toMatchObject({ etat: 'inconnu', raison: 'appariement_ancien' })
    await db.query("delete from attendances where check_time=$1::timestamptz", [`${veilleCoupure}T23:00:00Z`])
    await badge(`${lundi}T01:30:00Z`, 'out')
    await badge(`${lundi}T02:00:00Z`, 'in')
    // Jour civil de coupure : les sources des deux jours possibles diffèrent.
    expect(await lire(`${lundi}T02:30:00Z`)).toMatchObject({ etat: 'inconnu', raison: 'jour_indisponible' })
    await db.query("delete from attendances where check_time=$1::timestamptz", [`${lundi}T02:00:00Z`])
    await badge(`${mardi}T05:00:00Z`, 'in')
    expect(await lire(`${mardi}T05:30:00Z`)).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi })
  })
  it('observe les deux pauses anciennes dans le même appel sans les certifier', async () => {
    await init(); await activer(); await reprise()
    const veilleCoupure = (await db.query('select ($1::date-1)::text jour', [lundi])).rows[0].jour
    const now = `${lundi}T01:00:00Z`
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type) values($1,$2,$3,'in')", [ent,emp,`${veilleCoupure}T22:00:00Z`])
    const lire = async (personne = emp) => (await db.query('select encheck_semaine_pause_session_observation_ancienne($1,$2,$3) r', [ent,personne,now])).rows[0].r
    let r = await lire()
    expect(r).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu', raison: 'lecture_ancienne_non_verifiee', observation_ancienne: { trouvee: true, debut: '12:00' } })
    expect(r).not.toHaveProperty('trouvee')
    expect(await lire(autre)).toEqual({ ok: false })
    for (const [mode, raison] of [['absence','lecture_ancienne_ambigue'], ['divergente','lecture_ancienne_ambigue'], ['erreur','lecture_ancienne_erreur']]) {
      await db.query("select set_config('test.pause_ancienne',$1,true)", [mode])
      r = await lire()
      expect(r).toMatchObject({ etat: 'inconnu', raison })
      expect(r).not.toHaveProperty('observation_ancienne')
    }
    const droits = await db.query(`select
      has_function_privilege('anon','encheck_semaine_pause_session_observation_ancienne(uuid,uuid,timestamptz)','execute') a,
      has_function_privilege('authenticated','encheck_semaine_pause_session_observation_ancienne(uuid,uuid,timestamptz)','execute') b`)
    expect(droits.rows[0]).toEqual({ a: false, b: false })
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`savepoint droits_session; set local role ${role}`)
      await expect(db.query('select encheck_semaine_pause_session_observation_ancienne($1,$2,$3)', [ent,emp,now])).rejects.toThrow(/permission denied/i)
      await db.exec('rollback to savepoint droits_session; release savepoint droits_session')
    }
  })
  it('teste les enveloppes jeton avec les rôles client et une autorisation temporaire', async () => {
    await init()
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type) values($1,$2,statement_timestamp()-interval '1 hour','in')", [ent,emp])
    const privilege = await db.query(`select
      has_function_privilege('anon','encheck_semaine_observation_salarie(text)','execute') a,
      has_function_privilege('authenticated','encheck_semaine_observation_borne(text,uuid)','execute') b`)
    expect(privilege.rows[0]).toEqual({ a: false, b: false })
    // GRANT uniquement dans la transaction de test ; le SQL livré ne l'accorde pas.
    await db.exec('grant execute on function encheck_semaine_observation_salarie(text), encheck_semaine_observation_borne(text,uuid) to anon,authenticated')
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`savepoint role_client; set local role ${role}`)
      const salarie = async t => (await db.query('select encheck_semaine_observation_salarie($1) r', [t])).rows[0].r
      const borne = async (t, p) => (await db.query('select encheck_semaine_observation_borne($1,$2) r', [t,p])).rows[0].r
      expect(await salarie('salarie-valide')).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu', enterprise_id: ent, employee_id: emp })
      expect(await salarie('invalide')).toEqual({ ok: false })
      expect(await borne('borne-valide', emp)).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu', enterprise_id: ent, employee_id: emp })
      expect(await borne('borne-valide', autre)).toEqual({ ok: false })
      expect(await borne('invalide', emp)).toEqual({ ok: false })
      await db.exec('savepoint acces_interne')
      await expect(db.query('select encheck_semaine_pause_session_observation_ancienne($1,$2,statement_timestamp())', [ent,emp])).rejects.toThrow(/permission denied/i)
      await db.exec('rollback to savepoint acces_interne; release savepoint acces_interne')
      await db.exec('rollback to savepoint role_client; release savepoint role_client')
    }
    await db.query('update employees set is_active=false where id=$1', [emp])
    expect((await db.query("select encheck_semaine_observation_salarie('salarie-valide') r")).rows[0].r).toEqual({ ok: false })
    expect((await db.query("select encheck_semaine_observation_borne('borne-valide',$1) r", [emp])).rows[0].r).toEqual({ ok: false })
  })
  it('impose l’autorisation entreprise dans chaque lecture de session, même si le client la contourne', async () => {
    await init()
    const sansTransaction = path => readFileSync(path, 'utf8').replace(/^begin;$/m, '').replace(/^commit;$/m, '')
    await db.exec(sansTransaction('supabase/migrations/20261217170550_mode_pause_entreprise_pointage.sql'))
    await db.exec(sansTransaction('supabase/migrations/20261217171338_mode_pause_retrait_sans_repli.sql'))
    await db.exec(sansTransaction('supabase/preparations/horaires/20261221220000_semaine_pause_garde_entreprise.sql'))
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type) values($1,$2,statement_timestamp()-interval '1 hour','in')", [ent,emp])
    const salarie = async t => (await db.query('select encheck_semaine_pause_session_salarie($1) r', [t])).rows[0].r
    const borne = async (t, p) => (await db.query('select encheck_semaine_pause_session_borne($1,$2) r', [t,p])).rows[0].r
    // La ligne seule ne suffit pas : le verrou serveur est fermé.
    await db.query('insert into encheck_mode_pause_entreprise(enterprise_id,session_autorisee,bascule_effectuee) values($1,true,true)', [ent])
    expect(await salarie('salarie-valide')).toEqual({ ok: false })
    expect(await borne('borne-valide',emp)).toEqual({ ok: false })
    // Simulation locale de la future mise en service, jamais appliquée en production.
    await db.exec('create or replace function public.encheck_mode_pause_session_prete() returns boolean language sql immutable as $$ select true $$')
    await db.exec('grant execute on function encheck_semaine_pause_session_salarie(text), encheck_semaine_pause_session_borne(text,uuid) to anon,authenticated')
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`savepoint role_session; set local role ${role}`)
      const ancienSalarie = await salarie('salarie-valide')
      const ancienBorne = await borne('borne-valide',emp)
      for (const lecture of [ancienSalarie, ancienBorne]) {
        expect(lecture).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu', raison: 'pause_ancienne_non_historisee', enterprise_id: ent, employee_id: emp })
        expect(lecture).not.toHaveProperty('debut')
        expect(lecture).not.toHaveProperty('trouvee')
      }
      expect(await salarie('invalide')).toEqual({ ok: false })
      expect(await borne('invalide',emp)).toEqual({ ok: false })
      expect(await borne('borne-valide',autre)).toEqual({ ok: false })
      await db.exec('rollback to savepoint role_session; release savepoint role_session')
    }
    // La révocation s'applique à l'appel suivant, sans retour vers l'ancien lecteur.
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=false where enterprise_id=$1', [ent])
    expect(await salarie('salarie-valide')).toEqual({ ok: false })
    expect(await borne('borne-valide',emp)).toEqual({ ok: false })
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=true where enterprise_id=$1', [ent])
    await db.query('update enterprises set module_planning=false where id=$1', [ent])
    expect(await salarie('salarie-valide')).toEqual({ ok: false })
    expect(await borne('borne-valide',emp)).toEqual({ ok: false })
    await db.query('update enterprises set module_planning=true where id=$1', [ent])
    await db.query('update employees set is_active=false where id=$1', [emp])
    expect(await salarie('salarie-valide')).toEqual({ ok: false })
    expect(await borne('borne-valide',emp)).toEqual({ ok: false })
  })
  it('reprend la lecture après une bascule déjà effective et une révocation temporaire (état synthétique)', async () => {
    // Jeu préexistant, artificiellement daté dans le passé pour tester une
    // panne APRÈS coupure : on ne prétend pas avoir attendu une date réelle.
    const jours = preparerSemaine(semaineVide().map(j => ({ ...j, actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00' }))).jours
    await db.exec(`alter table encheck_semaine_prototype disable trigger encheck_semaine_prototype_garde;
      alter table encheck_semaine_prototype disable trigger encheck_semaine_prototype_garde_differee;`)
    await db.query("insert into encheck_semaine_transition_prototype(enterprise_id,effet_le,auteur_id) values($1,current_date-7,$2)", [ent,emp])
    await db.query("insert into encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule) values($1,null,current_date-7,'general',$3,$2,true,'04:00'),($1,$2,current_date-7,'herite',null,$2,false,null)", [ent,emp,jours])
    await db.exec(`alter table encheck_semaine_prototype enable trigger encheck_semaine_prototype_garde;
      alter table encheck_semaine_prototype enable trigger encheck_semaine_prototype_garde_differee;`)
    const sansTransaction = path => readFileSync(path, 'utf8').replace(/^begin;$/m, '').replace(/^commit;$/m, '')
    await db.exec(sansTransaction('supabase/migrations/20261217170550_mode_pause_entreprise_pointage.sql'))
    await db.exec(sansTransaction('supabase/migrations/20261217171338_mode_pause_retrait_sans_repli.sql'))
    await db.exec(sansTransaction('supabase/preparations/horaires/20261221220000_semaine_pause_garde_entreprise.sql'))
    // Remplacement exclusivement dans la transaction synthétique. Il ne lève
    // pas le verrou de production et ne valide pas le calcul nocturne complet.
    await db.exec('create or replace function public.encheck_mode_pause_session_prete() returns boolean language sql immutable as $$ select true $$')
    await db.query('insert into encheck_mode_pause_entreprise(enterprise_id,session_autorisee,bascule_effectuee) values($1,true,true)', [ent])
    await db.query("insert into attendances(enterprise_id,employee_id,check_time,check_type) values($1,$2,statement_timestamp()-interval '1 hour','in')", [ent,emp])
    const lire = async () => (await db.query("select encheck_semaine_pause_session_salarie('salarie-valide') r")).rows[0].r
    const initial = await lire()
    expect(initial).toMatchObject({ ok: true, systeme: 'versionne', etat: 'prevue', debut: '12:00', fin: '13:00' })
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=false where enterprise_id=$1', [ent])
    expect((await db.query('select encheck_mode_pause_interne($1) r',[ent])).rows[0].r.mode).toBe('indisponible')
    expect(await lire()).toEqual({ ok: false })
    await db.query('update encheck_mode_pause_entreprise set session_autorisee=true where enterprise_id=$1', [ent])
    expect(await lire()).toEqual(initial)
    await db.exec('savepoint retour_interdit')
    await expect(db.query('update encheck_mode_pause_entreprise set bascule_effectuee=false where enterprise_id=$1', [ent])).rejects.toThrow(/retour historique non automatique/)
    await db.exec('rollback to savepoint retour_interdit; release savepoint retour_interdit')
  })
  it('conserve la pause versionnée et marque inconnue une session ancienne sans historique de pause', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    const sansTransaction = path => readFileSync(path, 'utf8').replace(/^begin;$/m, '').replace(/^commit;$/m, '')
    await db.exec(sansTransaction('supabase/migrations/20261217170550_mode_pause_entreprise_pointage.sql'))
    await db.exec(sansTransaction('supabase/migrations/20261217171338_mode_pause_retrait_sans_repli.sql'))
    await db.exec(sansTransaction('supabase/preparations/horaires/20261221220000_semaine_pause_garde_entreprise.sql'))
    const lire = async instant => (await db.query('select encheck_semaine_pause_session_reponse($1,$2,$3) r', [ent,emp,instant])).rows[0].r
    const veilleCoupure = (await db.query('select ($1::date-1)::text jour', [lundi])).rows[0].jour
    await db.query("insert into attendances(enterprise_id,employee_id,check_time,check_type) values($1,$2,$3,'in')", [ent,emp,`${veilleCoupure}T22:00:00Z`])
    expect(await lire(`${lundi}T01:00:00Z`)).toMatchObject({ ok: true, systeme: 'ancien', etat: 'inconnu', raison: 'pause_ancienne_non_historisee' })
    await db.query('delete from attendances where employee_id=$1', [emp])
    await db.query("insert into attendances(enterprise_id,employee_id,check_time,check_type) values($1,$2,$3,'in')", [ent,emp,`${mardi}T08:00:00Z`])
    expect(await lire(`${mardi}T09:00:00Z`)).toMatchObject({ ok: true, systeme: 'versionne', etat: 'prevue', debut: '12:00', fin: '13:00', jour: mardi })
    expect(await lire(`${mardi}T09:00:00Z`.replace('09:00','09:30'))).toMatchObject({ ok: true, systeme: 'versionne', etat: 'prevue' })
    const droits = (await db.query("select has_function_privilege('anon','encheck_semaine_pause_session_reponse(uuid,uuid,timestamptz)','execute') a, has_function_privilege('authenticated','encheck_semaine_pause_session_reponse(uuid,uuid,timestamptz)','execute') b")).rows[0]
    expect(droits).toEqual({ a: false, b: false })
  })
  it('lie le périmètre des réponses de session aux jetons salarié et borne validés', async () => {
    await init(); await activer(); await reprise()
    const salarie = async jeton => (await db.query('select encheck_semaine_pause_session_salarie($1) r', [jeton])).rows[0].r
    const borne = async (jeton, personne) => (await db.query('select encheck_semaine_pause_session_borne($1,$2) r', [jeton,personne])).rows[0].r
    expect(await salarie('salarie-valide')).toEqual({ ok: true, etat: 'inconnu', raison: 'session_indisponible', enterprise_id: ent, employee_id: emp })
    expect(await borne('borne-valide', emp)).toEqual({ ok: true, etat: 'inconnu', raison: 'session_indisponible', enterprise_id: ent, employee_id: emp })
    expect(await salarie('invalide')).toEqual({ ok: false })
    expect(await borne('invalide', emp)).toEqual({ ok: false })
    expect(await borne('borne-valide', autre)).toEqual({ ok: false })
    await db.query('update employees set is_active=false where id=$1', [emp])
    expect(await salarie('salarie-valide')).toEqual({ ok: false })
    expect(await borne('borne-valide', emp)).toEqual({ ok: false })
    const droits = await db.query("select has_function_privilege('anon','encheck_semaine_pause_session_identifiee(uuid,uuid,timestamptz)','execute') a, has_function_privilege('authenticated','encheck_semaine_pause_session_identifiee(uuid,uuid,timestamptz)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('compare la session SQL et le calcul web pour doubles entrées, rebonds et plusieurs sessions', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    const iso = (jour, heure) => `${jour}T${heure}:00Z`
    const in1 = iso(mardi, '22:00'), now = iso(mercredi, '05:00')
    const cas = [
      [{ type: 'in', heure: in1 }],
      [{ type: 'in', heure: in1 }, { type: 'in', heure: iso(mardi, '23:00') }],
      [{ type: 'in', heure: in1 }, { type: 'out', heure: `${mardi}T22:00:30Z` }],
      [{ type: 'in', heure: iso(mardi, '06:00') }, { type: 'out', heure: iso(mardi, '14:00') }, { type: 'in', heure: in1 }],
      [{ type: 'in', heure: in1 }, { type: 'in', heure: iso(mercredi, '00:30') }],
    ]
    for (const evenements of cas) {
      await db.query('delete from attendances')
      for (const e of evenements) await db.query('insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,$4,null,false)', [ent,emp,e.heure,e.type])
      const actual = (await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r
      const annee = mardi.slice(0,4), mois = mardi.slice(0,7)
      const web = __internal.buildDaySummariesStrict({
        attendances: evenements.map((e,i) => ({ id: String(i), check_type: e.type, check_time: e.heure })),
        enterpriseCfg: { timezone: 'UTC', autoCloseEnabled: false }, basculeMinutes: 240,
        debutAnnee: `${annee}-01-01`, finAnnee: `${annee}-12-31`, debutMois: `${mois}-01`,
        finMois: new Date(Date.UTC(Number(annee),Number(mois.slice(5,7)),0)).toISOString().slice(0,10),
      })
      const ouverte = Object.entries(web).filter(([,r]) => r.openSessionsCount > 0)
      expect(ouverte).toHaveLength(1)
      expect(actual).toMatchObject({ ok: true, systeme: 'versionne', jour: ouverte[0][0] })
    }
    // Avant la bascule, le nouveau parcours retient la veille.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'in',null,false)", [ent,emp,iso(mercredi,'03:00')])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi })
    // Une sortie réelle ferme la session ; l'entrée suivante reprend le jour
    // métier correspondant à son propre instant.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'in',null,false),($1,$2,$4,'out',null,false),($1,$2,$5,'in',null,false)", [ent,emp,in1,iso(mercredi,'05:00'),iso(mercredi,'05:30')])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,iso(mercredi,'05:40')])).rows[0].r).toMatchObject({ ok: true, systeme: 'versionne', jour: mercredi })
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const periode = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: lundi, fin: mercredi })
    const badges = [
      { id: 'in1', check_type: 'in', check_time: in1 },
      { id: 'out1', check_type: 'out', check_time: iso(mercredi,'05:00') },
      { id: 'in2', check_type: 'in', check_time: iso(mercredi,'05:30') },
    ]
    const options = optionsPointagesTransition({ actif: true, lecture: periode.jours[mercredi], periode, fuseau: 'UTC', options: { referenceNow: iso(mercredi,'05:40') } })
    const premier = __internal.resoudrePointagesJournee(badges, mardi, options)
    const second = __internal.resoudrePointagesJournee(badges, mercredi, options)
    expect(premier.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['in1','out1']])
    expect(premier.totalSecondes).toBe(7 * 3600)
    expect(second.firstIn.id).toBe('in2')
    expect(second.lastOut).toBeNull()
    const annee = mercredi.slice(0,4), mois = mercredi.slice(0,7)
    const calcul = __internal.buildDaySummariesStrict({ attendances: badges, enterpriseCfg: { timezone: 'UTC', autoCloseEnabled: false }, basculeMinutes: 240,
      debutAnnee: `${mardi.slice(0,4)}-01-01`, finAnnee: `${annee}-12-31`, debutMois: `${mardi.slice(0,7)}-01`,
      finMois: new Date(Date.UTC(Number(annee), Number(mois.slice(5,7)), 0)).toISOString().slice(0,10) })
    expect(calcul[mardi].totalSeconds).toBe(premier.totalSecondes)
    expect(calcul[mercredi].firstInISO).toBe(second.firstIn.check_time)
    const pauseIdentifiee = (await db.query('select encheck_semaine_pause_session_identifiee($1,$2,$3) r', [ent,emp,iso(mercredi,'05:40')])).rows[0].r
    const instantane = { enterpriseId: ent, employeeId: emp, jour: mercredi, fuseau: 'UTC', lecture: periode.jours[mercredi], periode }
    const file = { enLigne: true, etat: 'synchronise', enAttente: 0, instance: 'test', generation: 1 }
    expect(verifierConcordanceSession({ avant: instantane, apres: structuredClone(instantane), pause: pauseIdentifiee, fileAvant: file, fileApres: { ...file } })).toEqual({ etat: 'revisions_concordantes', session: 'non_verifiee' })
    // Le même contrat vaut pour une nouvelle session en journée.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'in',null,false),($1,$2,$4,'out',null,false),($1,$2,$5,'in',null,false)", [ent,emp,iso(mardi,'06:00'),iso(mardi,'10:00'),iso(mardi,'11:00')])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,iso(mardi,'12:00')])).rows[0].r).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi })
    // Une double entrée hors seuil exige une clôture virtuelle : les deux
    // nouveaux parcours refusent plutôt que de faire croire à une paire sûre.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'in',null,false),($1,$2,$4,'in',null,false)", [ent,emp,iso(mardi,'06:00'),iso(mardi,'23:00')])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,iso(mardi,'23:30')])).rows[0].r).toEqual({ ok: true, etat: 'inconnu', raison: 'appariement_incompatible' })
    const doubleHorsSeuil = [
      { id: 'in1', check_type: 'in', check_time: iso(mardi,'06:00') },
      { id: 'in2', check_type: 'in', check_time: iso(mardi,'23:00') },
    ]
    expect(() => __internal.resoudrePointagesJournee(doubleHorsSeuil, mardi, { ...options, referenceNow: iso(mardi,'23:30') })).toThrow('Pointages versionnés indisponibles')
    // Une sortie orpheline ne rend pas l'entrée qui suit fiable.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'out',null,false),($1,$2,$4,'in',null,false)", [ent,emp,iso(mardi,'10:00'),iso(mardi,'11:00')])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,iso(mardi,'12:00')])).rows[0].r).toEqual({ ok: true, etat: 'inconnu', raison: 'paire_incomplete' })
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'in',null,false),($1,$2,$3,'out',null,false)", [ent,emp,in1])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r).toEqual({ ok: true, etat: 'inconnu', raison: 'session_ambigue' })
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3,'in',null,false),($1,$2,$3::timestamptz + interval '60 seconds','out',null,false)", [ent,emp,in1])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r).toEqual({ ok: true, etat: 'inconnu', raison: 'session_indisponible' })
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3::timestamptz - interval '33 hours','in',null,false),($1,$2,$3::timestamptz - interval '31 hours','out',null,false),($1,$2,$4,'in',null,false)", [ent,emp,now,in1])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r).toEqual({ ok: true, etat: 'inconnu', raison: 'historique_incomplet' })
    // Même un ancien pointage très éloigné ne prouve pas l'état à la coupure.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3::timestamptz - interval '100 hours','in',null,false),($1,$2,$4,'in',null,false)", [ent,emp,now,in1])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r).toEqual({ ok: true, etat: 'inconnu', raison: 'historique_incomplet' })
    expect((await db.query("select encheck_semaine_pause_session_salarie('invalide') r")).rows[0].r).toEqual({ ok: false })
    expect((await db.query("select encheck_semaine_pause_session_borne('borne-valide',$1) r", [autre])).rows[0].r).toEqual({ ok: false })
  })
  it('reprend après une paire ancienne prouvée et refuse les ancres ambiguës', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    const now = `${mercredi}T05:00:00Z`, entree = `${mardi}T22:00:00Z`
    const ajouter = async (decalage, type, anomalie = null, auto = false) => db.query(
      "insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3::timestamptz + $4::interval,$5,$6,$7)", [ent,emp,now,decalage,type,anomalie,auto])
    const lire = async () => (await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r
    await ajouter('-40 hours','in'); await ajouter('-33 hours','out'); await ajouter('-7 hours','in')
    const lignesInserees = await db.query('select check_type, estimation_remplacee_le from attendances order by check_time')
    expect(lignesInserees.rows).toEqual([
      { check_type: 'in', estimation_remplacee_le: null },
      { check_type: 'out', estimation_remplacee_le: null },
      { check_type: 'in', estimation_remplacee_le: null },
    ])
    expect(await lire()).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi })
    const web = __internal.buildDaySummariesStrict({
      attendances: (await db.query('select check_type,check_time from attendances order by check_time')).rows,
      enterpriseCfg: { timezone: 'UTC', autoCloseEnabled: false }, basculeMinutes: 240,
      debutAnnee: `${mardi.slice(0,4)}-01-01`, finAnnee: `${mardi.slice(0,4)}-12-31`,
      debutMois: `${mardi.slice(0,7)}-01`, finMois: new Date(Date.UTC(Number(mardi.slice(0,4)),Number(mardi.slice(5,7)),0)).toISOString().slice(0,10),
    })
    expect(new Date(web[mardi].firstInISO).toISOString()).toBe(new Date(entree).toISOString())
    expect(web[mardi].openSessionsCount).toBe(1)
    const badges = (await db.query('select check_type,check_time::text from attendances order by check_time')).rows
    const pointages = __internal.resoudrePointagesJournee(badges, mardi, { referenceNow: now })
    expect(new Date(pointages.firstIn.check_time).toISOString()).toBe(new Date(entree).toISOString())
    expect(pointages.lastOut).toBeNull()
    for (const evenements of [
      [['-33 hours','out']], // sortie isolée
      [['-40 hours','in']], // entrée non fermée
      [['-40 hours','in'],['-33 hours','out'],['-33 hours','out']], // simultané
      [['-45 hours','in'],['-40 hours','in'],['-33 hours','out']], // entrée précédente trop proche
      [['-34 hours','in'],['-33 hours','out','suspect']],
      [['-34 hours','in'],['-33 hours','out',null,true]],
      [['-33 hours -30 seconds','in'],['-33 hours','out']], // rebond
      [['-60 hours','in'],['-33 hours','out']], // paire trop longue
    ]) {
      await db.query('delete from attendances')
      for (const e of evenements) await ajouter(...e)
      await ajouter('-7 hours','in')
      expect(await lire()).toEqual({ ok: true, etat: 'inconnu', raison: 'historique_incomplet' })
    }
    // Sans instant, il est impossible de savoir de quel côté de la fenêtre se
    // situe le badge ; un ancien enregistrement ne doit pas être ignoré.
    await db.query('delete from attendances')
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,null,'in',null,false)", [ent,emp])
    await ajouter('-7 hours','in')
    expect(await lire()).toEqual({ ok: true, etat: 'inconnu', raison: 'historique_incomplet' })
  })
  it('ne traite pas une estimation référencée comme un badge fiable', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    await db.exec('alter table attendances add column estimation_source_id uuid')
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    const now = `${mercredi}T05:00:00Z`
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,estimation_source_id) values ($1,$2,$3::timestamptz-interval '40 hours','in',null),($1,$2,$3::timestamptz-interval '33 hours','out',$4),($1,$2,$3::timestamptz-interval '7 hours','in',null)", [ent,emp,now,emp])
    const lire = async () => (await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r
    expect(await lire()).toEqual({ ok: true, etat: 'inconnu', raison: 'historique_incomplet' })
    await db.query("delete from attendances where check_type='out'")
    await db.query("delete from attendances where check_time<$1::timestamptz-interval '32 hours'", [now])
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,estimation_source_id) values ($1,$2,$3::timestamptz-interval '6 hours','out',$4)", [ent,emp,now,emp])
    expect(await lire()).toEqual({ ok: true, etat: 'inconnu', raison: 'session_ambigue' })
  })
  it('attribue une nouvelle entrée après une sortie réelle de l’ancre', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    await db.exec("create or replace function encheck_seuil(uuid,text,numeric) returns numeric language sql stable as $$ select case when $2='appariement_heures' then 2 else $3 end $$")
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    const now = `${mercredi}T12:00:00Z`
    await db.query("insert into attendances (enterprise_id,employee_id,check_time,check_type,anomalie,is_auto_closed) values($1,$2,$3::timestamptz - interval '6 hours','in',null,false),($1,$2,$3::timestamptz - interval '4 hours 30 minutes','out',null,false),($1,$2,$3::timestamptz - interval '1 hour','in',null,false)", [ent,emp,now])
    expect((await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,now])).rows[0].r).toMatchObject({ ok: true, systeme: 'versionne', jour: mercredi })
  })
  it('refuse les changements de bascule et les secondes non prises en charge', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00:30' where id=$1", [modele])
    await activer(); await reprise()
    const lire = async jour => (await db.query("select encheck_semaine_pause_instant_salarie('salarie-valide',($1::date+time '02:00') at time zone 'UTC') r", [jour])).rows[0].r
    expect(await lire(mardi)).toEqual({ ok: true, etat: 'inconnu', raison: 'precision_bascule' })
    // Insérer de nouvelles décisions générales, comme le fera une future API
    // de paramètres qui n'existe pas encore dans l'éditeur.
    await db.query("insert into encheck_semaine_prototype(enterprise_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule) values($1,$2,'general',$3,$4,true,'04:00')", [ent,lundi,semaine(),emp])
    await db.query("insert into encheck_semaine_prototype(enterprise_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule) values($1,$2,'general',$3,$4,true,'05:00')", [ent,mardi,semaine(),emp])
    const mercredi = (await db.query('select ($1::date+1)::text j', [mardi])).rows[0].j
    expect(await lire(mardi)).toEqual({ ok: true, etat: 'inconnu', raison: 'bascules_differentes' })
    expect(await lire(mercredi)).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi })
  })
  it('respecte le fuseau et les changements d’heure sans soustraire une durée réelle', async () => {
    await init()
    await db.query("update enterprises set timezone='Europe/Paris' where id=$1", [ent])
    await db.query("update work_schedules set bascule='04:00' where id=$1", [modele])
    await activer(); await reprise()
    const jours = await db.query(`select d::text jour, (d-1)::text veille from
      (select x - extract(dow from x)::int d from (select make_date(extract(year from current_date)::int+3,3,31) x) a) b`)
    const { jour, veille } = jours.rows[0]
    const lire = async heure => (await db.query("select encheck_semaine_pause_instant_salarie('salarie-valide',($1::date+$2::time) at time zone 'Europe/Paris') r", [jour,heure])).rows[0].r
    expect(await lire('03:59:59')).toMatchObject({ ok: true, systeme: 'versionne', jour: veille })
    expect(await lire('04:00')).toMatchObject({ ok: true, systeme: 'versionne', jour })
    const automne = (await db.query(`select d::text jour, (d-1)::text veille from
      (select x - extract(dow from x)::int d from (select make_date(extract(year from current_date)::int+3,10,31) x) a) b`)).rows[0]
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const lecture = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: automne.veille, fin: automne.jour })
    // Les deux occurrences locales de 02:30 appartiennent à la veille.
    for (const heure of ['00:30','01:30']) {
      const r = await db.query("select encheck_semaine_pause_instant_salarie('salarie-valide',($1::date+$2::time) at time zone 'UTC') r", [automne.jour,heure])
      expect(r.rows[0].r).toMatchObject({ ok: true, systeme: 'versionne', jour: automne.veille })
      const web = jourEntreeTransition({ instant: `${automne.jour}T${heure}:00Z`, fuseau: 'Europe/Paris', lecture })
      expect(web).toMatchObject({ etat: 'connu', jour: r.rows[0].r.jour, revisionHoraire: r.rows[0].r.revision_horaire })
    }
    await db.query("update enterprises set timezone='invalide' where id=$1", [ent])
    expect(await lire('04:00')).toEqual({ ok: true, etat: 'inconnu', raison: 'fuseau' })
  })
  it('refuse une réponse de transition mal formée plutôt que de choisir l’ancien système', async () => {
    for (const valeur of [
      { ok: true, etat: 'disponible', jours: [] },
      { ok: true, etat: 'disponible', jours: [{ lecture: { systeme: 'indisponible' } }] },
      { ok: true, etat: 'disponible', jours: [{ lecture: { systeme: 'versionne' } }] },
      { ok: true, etat: 'inattendu' },
    ]) {
      await db.exec('savepoint periode_invalide')
      await expect(db.query('select encheck_semaine_transition_pause_depuis($1)', [valeur])).rejects.toThrow()
      await db.exec('rollback to savepoint periode_invalide; release savepoint periode_invalide')
    }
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
  it('transmet les versions SQL au moteur des attendus et des retards datés', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00',late_tolerance_minutes=15 where id=$1", [modele])
    await activer(); await reprise()
    const exception = semaine(); exception[1] = { ...exception[1], debut: '10:00', fin: '18:00' }
    await ecrire(ent,emp,mardi,'jour','personnel',exception)
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const transition = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: lundi, fin: mardi })
    const contexte = preparerContexteCalculTransition(transition, null, { debut: lundi, fin: mardi })
    expect(contexte.etat).toBe('complet')
    const heures = __internal.computeExpectedForRange({ startDate: lundi, endDate: mardi, plansParJour: contexte.plansParJour, holidaysSet: new Set(), absences: [] })
    expect(heures.expectedSeconds).toBe(16 * 3600)
    const retards = __internal.computeRetardsAlignedRetardsJSX({
      attendances: [
        { check_type: 'in', check_time: `${lundi}T08:16:00Z` },
        { check_type: 'in', check_time: `${mardi}T10:16:00Z` },
      ],
      scheduleResolved: contexte.scheduleResolved, schedulesParJour: contexte.schedulesParJour,
      startDate: lundi, endDate: mardi, timezone: 'UTC', holidaysSet: new Set(),
    })
    expect(retards).toEqual({ count: 2, total_minutes: 32, ignored_no_schedule: false })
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
  it('expose les révisions horaires et paramètres pour détecter une lecture périmée', async () => {
    await init(); await activer(); await reprise()
    const horaires = semaine(); horaires[1] = { ...horaires[1], debut: '22:00', fin: '06:00', pause: true, pauseDebut: '23:30', pauseFin: '00:30' }
    const premiere = await ecrire(ent,emp,mardi,'jour','personnel',horaires)
    const lire = async () => (await db.query('select encheck_semaine_source_prototype($1,$2,$3) r', [ent,emp,mardi])).rows[0].r
    const pause = async () => (await db.query('select encheck_semaine_transition_pause_salarie($1,$2) r', ['salarie-valide',mardi])).rows[0].r
    const avant = await lire(), pauseAvant = await pause()
    expect(avant.horaire.revision).toEqual({ type: 'exception', id: String(premiere.rows[0].id) })
    expect(pauseAvant.revision_horaire).toEqual(avant.horaire.revision)
    expect(pauseAvant.revision_parametres).toEqual(avant.parametres.revision)
    const corrigee = structuredClone(horaires); corrigee[1].pauseDebut = '23:00'
    const seconde = await ecrire(ent,emp,mardi,'jour','personnel',corrigee,premiere.rows[0].id)
    const apres = await lire(), pauseApres = await pause()
    expect(apres.horaire.revision).toEqual({ type: 'exception', id: String(seconde.rows[0].id) })
    expect(apres.horaire.revision).not.toEqual(avant.horaire.revision)
    expect(pauseApres.revision_horaire).toEqual(apres.horaire.revision)
    expect(pauseApres.revision_parametres).toEqual(avant.parametres.revision)
    expect(pauseAvant.debut).toBe('23:30')
    expect(pauseApres.debut).toBe('23:00')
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
    expect(await parametres(emp,lundi)).toMatchObject({ etat: 'connu', source: 'general', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(await parametres(emp2,lundi)).toMatchObject({ etat: 'connu', source: 'modele', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(await parametres(emp3,lundi)).toMatchObject({ etat: 'connu', source: 'personnel', bascule: '03:00:00', tolerance_minutes: 7 })
    const client = { rpc: async (_nom, args) => {
      const { rows } = await db.query('select encheck_semaine_prototype_periode_admin($1,$2,$3,$4) r', [args.p_enterprise,args.p_employee,args.p_debut,args.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const lecture = await chargerSemaineAdmin(client, { enterpriseId: ent, employeeId: emp2, debut: lundi, fin: mardi })
    expect(lecture.parametresParJour[lundi]).toMatchObject({ etat: 'connu', source: 'modele', bascule: '04:05:30', tolerance_minutes: 15 })
    expect(analyserParametresPointage(lecture, { debut: lundi, fin: mardi })).toEqual({ etat: 'incompatible', raison: 'precision_bascule', joursIncompatibles: [lundi,mardi] })
    const version = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp3])).rows[0].id
    await ecrire(ent,emp3,mardi,'semaine','personnel',semaine(),version)
    expect(await parametres(emp3,lundi)).toMatchObject({ etat: 'connu', bascule: '03:00:00' })
    expect(await parametres(emp3,mardi)).toMatchObject({ etat: 'connu', source: 'personnel', bascule: '03:00:00', tolerance_minutes: 7 })
    const versionHeritee = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp])).rows[0].id
    await ecrire(ent,emp,mardi,'semaine','personnel',semaine(),versionHeritee)
    expect(await parametres(emp,lundi)).toMatchObject({ etat: 'connu', source: 'general' })
    expect(await parametres(emp,mardi)).toMatchObject({ etat: 'connu', source: 'personnel', bascule: '04:05:30', tolerance_minutes: 15 })
    const versionModele = (await db.query('select id from encheck_modele_semaine_prototype where modele_id=$1', [modele])).rows[0].id
    await db.query('select encheck_modele_semaine_prototype_ecrire($1,$2,$3,$4,$5)', [ent,modele,mardi,semaine(),versionModele])
    expect(await parametres(emp2,mardi)).toMatchObject({ etat: 'connu', source: 'modele', bascule: '04:05:30', tolerance_minutes: 15 })
    const droits = await db.query("select has_function_privilege('anon','encheck_semaine_prototype_parametres(uuid,uuid,date)','execute') a, has_function_privilege('authenticated','encheck_semaine_prototype_parametres(uuid,uuid,date)','execute') b")
    expect(droits.rows[0]).toEqual({ a: false, b: false })
  })
  it('relie une modification de semaine héritée au planning, à la session et au calcul de nuit', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00',late_tolerance_minutes=15 where id=$1", [modele])
    await activer(); await reprise()
    const mercredi = (await db.query('select ($1::date+1)::text jour', [mardi])).rows[0].jour
    const ancienne = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp])).rows[0].id
    const nuit = semaine()
    nuit[1] = { ...nuit[1], debut: '22:00', fin: '06:00', pause: true, pauseDebut: '23:30', pauseFin: '00:30' }
    await ecrire(ent,emp,mardi,'semaine','personnel',nuit,ancienne)
    const client = { rpc: async (_nom, a) => {
      const { rows } = await db.query('select encheck_semaine_transition_periode_admin($1,$2,$3,$4) r', [a.p_enterprise,a.p_employee,a.p_debut,a.p_fin])
      return { data: rows[0].r, error: null }
    } }
    const periode = await chargerTransitionAdmin(client, { enterpriseId: ent, employeeId: emp, debut: lundi, fin: mercredi })
    expect(periode.jours[mardi].horaire.plan).toMatchObject({ start_time: '22:00', end_time: '06:00', break_start: '23:30', break_end: '00:30' })
    expect(periode.jours[mardi].parametres).toMatchObject({ etat: 'connu', bascule: '04:00:00', tolerance_minutes: 15 })
    const debut = `${mardi}T22:00:00Z`, fin = `${mercredi}T06:00:00Z`
    await db.query("insert into attendances(enterprise_id,employee_id,check_time,check_type) values($1,$2,$3,'in')", [ent,emp,debut])
    const session = (await db.query('select encheck_semaine_pause_session_interne($1,$2,$3) r', [ent,emp,`${mercredi}T00:15:00Z`])).rows[0].r
    expect(session).toMatchObject({ ok: true, systeme: 'versionne', jour: mardi, etat: 'prevue', debut: '23:30', fin: '00:30' })
    expect(session.revision_horaire).toEqual(periode.jours[mardi].horaire.revision)
    const badges = [{ id: 'entree', check_type: 'in', check_time: debut }, { id: 'sortie', check_type: 'out', check_time: fin }]
    const calcul = calculerPointagesTransition({ raw: badges, date: mardi, periode, fuseau: 'UTC', options: {
      referenceNow: `${mercredi}T07:00:00Z`, pausesCompletes: true,
      pauses: [{ id: 'pause', statut: 'reelle', source: 'pointee', debutISO: `${mardi}T23:30:00Z`, finISO: `${mercredi}T00:30:00Z` }],
    } })
    expect(calcul.validPairs.map(p => [p.in.id, p.out.id])).toEqual([['entree','sortie']])
    expect(calcul.totalSecondesBrut).toBe(8 * 3600)
    expect(calcul.totalSecondes).toBe(7 * 3600)
  })
  it('conserve les paramètres du modèle à la date de détachement et ne les change plus ensuite', async () => {
    await init()
    await db.query("update work_schedules set bascule='04:00',late_tolerance_minutes=15 where id=$1", [modele])
    await activer(); await reprise()
    const ancienne = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp2])).rows[0].id
    await ecrire(ent,emp2,mardi,'semaine','personnel',semaine(),ancienne)
    const lire = async jour => (await db.query('select encheck_semaine_prototype_parametres($1,$2,$3) r', [ent,emp2,jour])).rows[0].r
    expect(await lire(lundi)).toMatchObject({ etat: 'connu', source: 'modele', bascule: '04:00:00', tolerance_minutes: 15 })
    expect(await lire(mardi)).toMatchObject({ etat: 'connu', source: 'personnel', bascule: '04:00:00', tolerance_minutes: 15 })
    await db.query("insert into encheck_modele_semaine_prototype(enterprise_id,modele_id,effet_le,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values($1,$2,$3,$4,$5,true,'05:00',20)", [ent,modele,mardi,semaine(),emp])
    expect(await lire(mardi)).toMatchObject({ etat: 'connu', source: 'personnel', bascule: '04:00:00', tolerance_minutes: 15 })
  })
  it('conserve la distinction entre paramètres connus nuls et source inconnue', async () => {
    await init(); await activer(); await reprise()
    const ancienne = (await db.query('select id from encheck_semaine_prototype where employee_id=$1', [emp])).rows[0].id
    await ecrire(ent,emp,mardi,'semaine','personnel',semaine(),ancienne)
    expect((await db.query('select encheck_semaine_prototype_parametres($1,$2,$3) r', [ent,emp,mardi])).rows[0].r)
      .toMatchObject({ etat: 'connu', bascule: null, tolerance_minutes: null })
    const nouveau = '20000000-0000-0000-0000-000000000009'
    await db.query('insert into employees values($1,$2,true)', [nouveau,ent])
    const herite = await ecrire(ent,nouveau,lundi,'semaine','herite',null)
    await db.query("insert into encheck_semaine_prototype(enterprise_id,effet_le,mode,jours,auteur_id,parametres_connus) values($1,$2,'general',$3,$4,false)", [ent,mardi,semaine(),emp])
    await ecrire(ent,nouveau,mardi,'semaine','personnel',semaine(),herite.rows[0].id)
    expect((await db.query('select encheck_semaine_prototype_parametres($1,$2,$3) r', [ent,nouveau,mardi])).rows[0].r).toEqual({ etat: 'inconnu' })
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
