import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent = '10000000-0000-0000-0000-000000000001'
const autre = '10000000-0000-0000-0000-000000000002'
const emp = '20000000-0000-0000-0000-000000000001'
const m1 = '30000000-0000-0000-0000-000000000001'
const m2 = '30000000-0000-0000-0000-000000000002'
let db
const resoudre = async (date, entreprise = ent, salarie = emp) =>
  (await db.query('select public.encheck_horaire_version_resoudre($1,$2,$3) as resultat', [entreprise, salarie, date])).rows[0].resultat
beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated;')
  await db.exec(readFileSync('supabase/preparations/horaires/20261220140000_horaires_versions_fondation.sql', 'utf8'))
  await db.query(`insert into encheck_horaire_modele_version(enterprise_id,modele_id,effet_le,etat,nom,debut,fin,jours,pause) values
    ($1,$2,'2027-01-03','horaire','Matin','08:00','16:00',array[1,2,3,4,5]::smallint[],false),
    ($1,$2,'2027-01-09','horaire','Matin révisé','09:00','17:00',array[1,2,3,4,5]::smallint[],false),
    ($1,$3,'2027-01-04','horaire','Soir','16:00','23:00',array[1,2,3,4,5]::smallint[],false),
    ($4,$3,'2027-01-01','horaire','Autre entreprise','05:00','12:00',array[1]::smallint[],false)`, [ent,m1,m2,autre])
  await db.query(`insert into encheck_horaire_general_version(enterprise_id,effet_le,modele_id) values
    ($1,'2027-01-02',$2),($1,'2027-01-06',$3),($1,'2027-01-08',$2),($1,'2027-01-13',null)`, [ent,m1,m2])
  await db.query(`insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,mode,modele_id,debut,fin,jours,pause) values
    ($1,$2,'2027-01-01','general',null,null,null,null,null),
    ($1,$2,'2027-01-10','modele',$3,null,null,null,null),
    ($1,$2,'2027-01-11','personnel',null,'20:00','06:00',array[1,2]::smallint[],false),
    ($1,$2,'2027-01-12','aucun',null,null,null,null,null),
    ($1,$2,'2027-01-13','general',null,null,null,null,null)`, [ent,emp,m2])
})
afterAll(async () => { await db.close() })
describe('fondation des versions horaires à effet explicite', () => {
  it('ne prétend rien savoir avant chaque premier événement ni avant la première version du modèle', async () => {
    expect(await resoudre('2026-12-31')).toEqual({ etat: 'inconnu' })
    expect(await resoudre('2027-01-01')).toEqual({ etat: 'inconnu', mode: 'general' })
    expect(await resoudre('2027-01-02')).toEqual({ etat: 'inconnu', mode: 'general' })
  })
  it('suit les changements du général et ceux du modèle sans réécrire le passé', async () => {
    expect(await resoudre('2027-01-03')).toMatchObject({ etat: 'connu', mode: 'general', modele_id: m1, debut: '08:00:00' })
    expect(await resoudre('2027-01-06')).toMatchObject({ etat: 'connu', mode: 'general', modele_id: m2, debut: '16:00:00' })
    expect(await resoudre('2027-01-08')).toMatchObject({ etat: 'connu', modele_id: m1, debut: '08:00:00' })
    expect(await resoudre('2027-01-09')).toMatchObject({ etat: 'connu', modele_id: m1, debut: '09:00:00' })
    expect(await resoudre('2027-01-03')).toMatchObject({ debut: '08:00:00' })
  })
  it('distingue modèle précis, personnel, aucun et général explicitement absent', async () => {
    expect(await resoudre('2027-01-10')).toMatchObject({ etat: 'connu', mode: 'modele', modele_id: m2 })
    expect(await resoudre('2027-01-11')).toMatchObject({ etat: 'connu', mode: 'personnel', debut: '20:00:00', fin: '06:00:00' })
    expect(await resoudre('2027-01-12')).toEqual({ etat: 'aucun', mode: 'aucun' })
    expect(await resoudre('2027-01-13')).toEqual({ etat: 'aucun', mode: 'general' })
  })
  it('une dérogation d’un jour ne remplace ni l’habitude ni le jour suivant', async () => {
    await db.query("insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,portee,mode,debut,fin,jours,pause) values ($1,$2,'2027-01-07','jour','personnel','11:00','19:00',array[4]::smallint[],false)", [ent,emp])
    expect(await resoudre('2027-01-06')).toMatchObject({ mode:'general', modele_id:m2, debut:'16:00:00' })
    expect(await resoudre('2027-01-07')).toMatchObject({ mode:'personnel', debut:'11:00:00' })
    expect(await resoudre('2027-01-08')).toMatchObject({ mode:'general', modele_id:m1, debut:'08:00:00' })
    await expect(db.query("insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,portee,mode) values ($1,$2,'2027-01-07','jour','general')", [ent,emp])).rejects.toThrow()
  })
  it('ne traverse pas les entreprises et ne divulgue pas un modèle étranger', async () => {
    expect(await resoudre('2027-01-10', autre)).toEqual({ etat: 'inconnu' })
    await db.query("insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,mode,modele_id) values ($1,$2,'2027-01-14','modele',$3)", [ent,emp,'30000000-0000-0000-0000-000000000003'])
    await db.query("insert into encheck_horaire_modele_version(enterprise_id,modele_id,effet_le,etat,nom,debut,fin,jours,pause) values ($1,$2,'2027-01-01','horaire','Privé','06:00','12:00',array[1]::smallint[],false)", [autre,'30000000-0000-0000-0000-000000000003'])
    expect(await resoudre('2027-01-14')).toEqual({ etat: 'inconnu', mode: 'modele' })
  })
  it('rejette les doublons de date, les versions incomplètes et la modification de versions existantes', async () => {
    await expect(db.query("insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,mode) values ($1,$2,'2027-01-01','general')", [ent,emp])).rejects.toThrow()
    await expect(db.query("insert into encheck_horaire_affectation_version(enterprise_id,employee_id,effet_le,mode) values ($1,$2,'2027-01-15','personnel')", [ent,emp])).rejects.toThrow()
    await expect(db.query('update encheck_horaire_modele_version set debut=\'10:00\'')).rejects.toThrow()
    await expect(db.query('delete from encheck_horaire_affectation_version')).rejects.toThrow()
    await expect(db.exec('truncate encheck_horaire_modele_version')).rejects.toThrow()
  })
  it('annule toute version lors d’un rollback', async () => {
    await db.exec("begin; insert into encheck_horaire_general_version(enterprise_id,effet_le) values ('" + ent + "','2027-02-01'); rollback;")
    const rows = (await db.query("select * from encheck_horaire_general_version where effet_le='2027-02-01'")).rows
    expect(rows).toHaveLength(0)
  })
  it('ne donne aucun droit direct de lecture, écriture ou exécution aux clients', async () => {
    const { rows } = await db.query("select has_table_privilege('authenticated','public.encheck_horaire_affectation_version','SELECT') as lecture, has_table_privilege('authenticated','public.encheck_horaire_affectation_version','INSERT') as ecriture, has_function_privilege('authenticated','public.encheck_horaire_version_resoudre(uuid,uuid,date)','EXECUTE') as resolution, has_function_privilege('anon','public.encheck_horaire_version_resoudre(uuid,uuid,date)','EXECUTE') as anonyme")
    expect(rows[0]).toEqual({ lecture: false, ecriture: false, resolution: false, anonyme: false })
  })
})
