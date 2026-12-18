import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { enregistrerCasesPlanning, lireCasesPlanning } from '../planningCases'
import { resoudreCasePlanning } from '../resoudreCasePlanning'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const etranger = '20000000-0000-0000-0000-000000000002'
let db, dates
const jour = (date, patch = {}) => ({ jour: date, actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00', repriseGeneral: false, revision: null, ...patch })
const ecrire = (employee, jours, entreprise = ent) => db.query('select encheck_planning_cases_ecrire($1,$2,$3) n',[entreprise,employee,jours])
const lire = async (employees = [emp], entreprise = ent) => (await db.query('select encheck_planning_cases_lire($1,$2,$3,$4) r',[entreprise,employees,dates[0],dates[3]])).rows[0].r
async function refuse(action, regex) {
  await db.exec('savepoint test_refus')
  await expect(action()).rejects.toThrow(regex)
  await db.exec('rollback to savepoint test_refus; release savepoint test_refus')
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('test.admin',true),'')::uuid $$;
    create function encheck_fiche_planning_autorise(e uuid,a text) returns boolean language sql stable as $$
      select e='${ent}'::uuid and current_setting('test.permission',true)='oui'
        and exists(select 1 from enterprises where id=e and module_planning is true) $$;
    insert into enterprises values('${ent}','UTC',true,true),('${autre}','UTC',true,true);
    insert into employees values('${emp}','${ent}',true),('${etranger}','${autre}',true);`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
  dates = (await db.query("select array_agg((current_date+i)::text order by i) dates from generate_series(1,4) i")).rows[0].dates
})
afterAll(() => db.close())
beforeEach(async () => { await db.exec(`begin; select set_config('test.admin','${emp}',true); select set_config('test.permission','oui',true)`) })
afterEach(async () => db.exec('rollback'))

describe('cases Planning partagées', () => {
  it('calcule la première date éditable avec le fuseau serveur sans transition', async () => {
    expect((await lire()).date_minimale).toBe(dates[0])
    await db.query("update enterprises set timezone='Fuseau/invalide' where id=$1", [ent])
    await refuse(() => lire(), /Planning indisponible/)
  })
  it('relie service, base synthétique et résolution sans modifier les autres cases', async () => {
    const client = { rpc: async (nom, args) => {
      try {
        const resultat = nom === 'encheck_planning_cases_lire'
          ? await db.query('select encheck_planning_cases_lire($1,$2,$3,$4) r', [args.p_enterprise,args.p_employees,args.p_debut,args.p_fin])
          : await db.query('select encheck_planning_cases_ecrire($1,$2,$3) r', [args.p_enterprise,args.p_employee,args.p_jours])
        return { data: resultat.rows[0].r, error: null }
      } catch (error) { return { data: null, error } }
    } }
    const lireService = () => lireCasesPlanning(client, { enterpriseId: ent, employeeIds: [emp], debut: dates[0], fin: dates[3] })
    await enregistrerCasesPlanning(client, { enterpriseId: ent, jours: [jour(dates[0]), jour(dates[1], { debut: '09:00' })] })
    await enregistrerCasesPlanning(client, { enterpriseId: ent, employeeId: emp, jours: [jour(dates[0], { debut: '10:00' })] })
    let lignes = await lireService()
    const baseGenerale = { etat: 'horaire', horaire: { debut:'07:00', fin:'16:00', pause:false, pauseDebut:null, pauseFin:null } }
    const args = date => ({ jour: date, personnelle: lignes.find(l => l.employee_id === emp && l.jour === date) || null,
      generale: lignes.find(l => l.employee_id === null && l.jour === date) || null, basePersonnelle: null, baseGenerale })
    expect(resoudreCasePlanning(args(dates[0]))).toMatchObject({ source: 'personnel', horaire: { debut: '10:00' } })
    expect(resoudreCasePlanning(args(dates[1]))).toMatchObject({ source: 'general', horaire: { debut: '09:00' } })
    const reprise = jour(dates[0], { actif:false, debut:null, fin:null, pause:false, pauseDebut:null, pauseFin:null, repriseGeneral:true, revision:'1' })
    await enregistrerCasesPlanning(client, { enterpriseId: ent, employeeId: emp, jours: [reprise] })
    lignes = await lireService()
    expect(resoudreCasePlanning(args(dates[0]))).toMatchObject({ source: 'general', horaire: { debut: '08:00' } })
    expect(resoudreCasePlanning(args(dates[1]))).toMatchObject({ source: 'general', horaire: { debut: '09:00' } })
    expect(lignes).toHaveLength(3)
  })
  it('enregistre plusieurs jours différents atomiquement et conserve le général séparé', async () => {
    expect((await ecrire(null,[jour(dates[0])])).rows[0].n).toBe(1)
    const mercredi = jour(dates[1], { debut: '22:00', fin: '06:00', pauseDebut: '23:30', pauseFin: '00:30' })
    const repos = jour(dates[2], { actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null })
    expect((await ecrire(emp,[mercredi,repos])).rows[0].n).toBe(2)
    expect((await lire()).lignes).toMatchObject([
      { employee_id: null, jour: dates[0], debut: '08:00', revision: '1' },
      { employee_id: emp, jour: dates[1], debut: '22:00', fin: '06:00', pauseDebut: '23:30', revision: '1' },
      { employee_id: emp, jour: dates[2], actif: false, debut: null },
    ])
  })
  it('refuse le lot entier si une révision ou un jour est invalide', async () => {
    await ecrire(emp,[jour(dates[0])])
    await refuse(() => ecrire(emp,[jour(dates[1]),jour(dates[0],{ revision: null })]), /planning a changé/)
    expect((await lire()).lignes).toHaveLength(1)
    await ecrire(emp,[jour(dates[0],{ revision: '1', debut: '09:00' })])
    expect((await lire()).lignes[0]).toMatchObject({ debut: '09:00', revision: '2' })
    const historique = (await db.query('select revision::text,debut::text from encheck_planning_cases where enterprise_id=$1 and employee_id=$2 and jour=$3 order by revision', [ent,emp,dates[0]])).rows
    expect(historique).toEqual([{ revision:'1', debut:'08:00:00' }, { revision:'2', debut:'09:00:00' }])
    await refuse(() => db.query('delete from encheck_planning_cases where employee_id=$1',[emp]), /Version immuable/)
    await refuse(() => ecrire(emp,[jour(dates[1]),jour(dates[2],{ pauseDebut:'18:00',pauseFin:'19:00' })]), /Pause hors/)
    expect((await lire()).lignes).toHaveLength(1)
  })
  it('conserve la couleur d’une case lors d’une modification groupée puis permet de la retirer', async () => {
    await ecrire(emp,[jour(dates[0],{ couleur:'#aabbcc' })])
    expect((await lire()).lignes[0].couleur).toBe('#aabbcc')
    await ecrire(emp,[jour(dates[0],{ revision:'1', debut:'09:00' })])
    expect((await lire()).lignes[0]).toMatchObject({ debut:'09:00',couleur:'#aabbcc',revision:'2' })
    await ecrire(emp,[jour(dates[0],{ revision:'2', couleur:null })])
    expect((await lire()).lignes[0]).not.toHaveProperty('couleur')
  })
  it('enregistre le retour au général distinctement d’un repos et conserve la révision', async () => {
    const general = jour(dates[0], { actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null, repriseGeneral: true })
    await refuse(() => ecrire(null,[general]), /Retour général invalide/)
    await ecrire(emp,[jour(dates[0])])
    await ecrire(emp,[{ ...general, revision: '1' }])
    expect((await lire()).lignes[0]).toMatchObject({ employee_id: emp, actif: false, repriseGeneral: true, revision: '2' })
    await refuse(() => ecrire(emp,[{ ...general, revision: '2', actif: true }]), /Retour général invalide/)
  })
  it('protège les périmètres, les modules et les droits', async () => {
    await refuse(() => ecrire(etranger,[jour(dates[0])]), /indisponible/)
    await refuse(() => lire([etranger]), /indisponible/)
    await db.exec("select set_config('test.permission','non',true)")
    await refuse(() => ecrire(emp,[jour(dates[0])]), /indisponible/)
    await refuse(() => lire(), /indisponible/)
    await db.exec("select set_config('test.permission','oui',true)")
    await db.query('update enterprises set module_planning=false where id=$1',[ent])
    await refuse(() => ecrire(emp,[jour(dates[0])]), /indisponible/)
    await refuse(() => lire(), /indisponible/)
  })
  it('exige un motif pour les corrections, refuse les doublons et les droits directs', async () => {
    const hier = (await db.query("select (current_date-1)::text d")).rows[0].d
    await refuse(() => ecrire(emp,[jour(hier)]), /Motif de correction requis/)
    await db.query('select encheck_planning_cases_ecrire($1,$2,$3,$4)', [ent,emp,[jour(hier)],'  Correction du relevé  '])
    expect((await db.query('select auteur_id,motif_correction from encheck_planning_cases where jour=$1',[hier])).rows[0]).toEqual({ auteur_id:emp,motif_correction:'Correction du relevé' })
    await refuse(() => ecrire(emp,[jour(dates[0]),jour(dates[0])]), /Jour répété/)
    const droits = (await db.query("select has_function_privilege('anon','encheck_planning_cases_ecrire(uuid,uuid,jsonb,text)','execute') a, has_function_privilege('authenticated','encheck_planning_cases_ecrire(uuid,uuid,jsonb,text)','execute') b, has_table_privilege('authenticated','encheck_planning_cases','select') c")).rows[0]
    expect(droits).toEqual({ a:false,b:false,c:false })
  })
})
