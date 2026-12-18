import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
let db
const acteur = nom => db.query("select set_config('lab.acteur',$1,true)",[nom])
const corriger = (opts = {}) => {
 const { ent='e1', salarie='s1', jour='2026-10-08', aujourdhui='2026-10-15', revision=0, etat='travail', horaire={debut:'09:00',fin:'17:00',pause:false}, motif='Correction terrain', confirmation=false }=opts
 return db.query('select lab_planning.corriger($1,$2,$3,$4,$5,$6,$7,$8,$9) as revision',[ent,salarie,jour,aujourdhui,revision,etat,horaire,motif,confirmation])
}
const etablir = (salarie='s1') => db.query("select lab_planning.etablir('e1',$1,'2026-10-01','2026-10-31',$2) as id",[salarie,{ exemple:'photographie de fixture' }])
async function echec(action) { await db.exec('savepoint essai'); try { await action(); throw new Error('Échec attendu') } catch(e) { await db.exec('rollback to savepoint essai; release savepoint essai'); return e } }
beforeAll(async () => { db = new PGlite(); await db.exec("select set_config('lab.execution_autorisee','oui',false)"); await db.exec(readFileSync('supabase/preparations/planning-regles/laboratoire.sql','utf8')) })
afterAll(async () => db.close())
beforeEach(async () => { await db.exec("begin; insert into lab_planning.personnes values ('admin','e1','admin',true,true),('manager','e1','manager',true,false),('autre','e2','admin',true,true),('sanspaie','e1','admin',true,false); insert into lab_planning.salaries values ('s1','e1'),('s2','e1');"); await acteur('admin') })
afterEach(async () => db.exec('rollback'))
describe('laboratoire SQL isolé : pas une preuve Auth/RLS de production', () => {
 it('protège un bulletin établi pour un salarié sans bloquer un autre', async () => {
  await etablir(); await acteur('manager')
  expect((await echec(() => corriger())).message).toMatch(/Administrateur requis/)
  expect((await corriger({ salarie:'s2' })).rows[0].revision).toBe(1)
 })
 it('laisse un admin confirmer et journalise sans modifier le bulletin', async () => {
  await etablir(); const avant=(await db.query('select * from lab_planning.bulletins')).rows
  expect((await echec(() => corriger({ confirmation:false }))).message).toMatch(/confirmation requis/)
  expect((await corriger({ confirmation:true })).rows[0].revision).toBe(1)
  expect((await db.query('select * from lab_planning.bulletins')).rows).toEqual(avant)
  expect((await db.query('select acteur,motif,avant,apres,bulletin_protege from lab_planning.exceptions_journal')).rows[0]).toMatchObject({ acteur:'admin', motif:'Correction terrain', avant:null, bulletin_protege:true, apres:{ revision:1, etat:'travail' } })
 })
 it('7 jours inclus par défaut et motif obligatoire dans le passé', async () => {
  expect((await echec(() => corriger({ jour:'2026-10-07' }))).message).toMatch(/Hors limite/)
  expect((await echec(() => corriger({ motif:'  ' }))).message).toMatch(/Motif requis/)
  expect((await corriger()).rows[0].revision).toBe(1)
 })
 it('30 jours uniquement après réglage admin avec révision et audit', async () => {
  await acteur('manager'); expect((await echec(() => db.query("select lab_planning.regler('e1',30,0)"))).message).toMatch(/Administrateur requis/)
  await acteur('admin'); await db.query("select lab_planning.regler('e1',30,0)")
  expect((await echec(() => db.query("select lab_planning.regler('e1',7,0)"))).message).toMatch(/ailleurs/)
  expect((await corriger({ jour:'2026-09-15' })).rows[0].revision).toBe(1)
  expect((await db.query('select acteur,ancien,nouveau,revision from lab_planning.regles_journal')).rows).toEqual([{acteur:'admin',ancien:7,nouveau:30,revision:1}])
 })
 it('refuse le conflit de révision sans écrire ni journaliser', async () => {
  await corriger(); expect((await echec(() => corriger())).message).toMatch(/ailleurs/)
  expect((await db.query('select count(*)::int n from lab_planning.exceptions_journal')).rows[0].n).toBe(1)
 })
 it('exige les droits paie et respecte le périmètre entreprise', async () => {
  await acteur('sanspaie'); expect((await echec(() => etablir())).message).toMatch(/Accès refusé/)
  await acteur('autre'); expect((await echec(() => corriger())).message).toMatch(/Accès refusé/)
 })
 it('refuse d’écraser un bulletin établi', async () => {
  await etablir(); expect((await echec(() => etablir())).code).toBe('23505')
  expect((await db.query('select count(*)::int n from lab_planning.bulletins')).rows[0].n).toBe(1)
 })
 it('les corrections successives conservent l’avant et l’après', async () => {
  await corriger(); await corriger({ revision:1, etat:'repos', horaire:null })
  expect((await db.query('select avant,apres from lab_planning.exceptions_journal order by apres->>\'revision\'')).rows[1]).toMatchObject({ avant:{etat:'travail',revision:1}, apres:{etat:'repos',revision:2} })
 })
 it('refuse la modification directe du bulletin et du journal', async () => {
  await etablir(); await corriger({ confirmation:true })
  expect((await echec(() => db.query("update lab_planning.bulletins set contenu='{}'::jsonb"))).message).toMatch(/Historique immuable/)
  expect((await echec(() => db.query("delete from lab_planning.exceptions_journal"))).message).toMatch(/Historique immuable/)
 })
 it('annule la correction si l’écriture du journal échoue', async () => {
  await db.exec('alter table lab_planning.exceptions_journal add constraint lab_journal_impossible check(false)')
  expect((await echec(() => corriger())).code).toBe('23514')
  expect((await db.query('select count(*)::int n from lab_planning.exceptions')).rows[0].n).toBe(0)
  expect((await db.query('select count(*)::int n from lab_planning.exceptions_journal')).rows[0].n).toBe(0)
 })
 it('autorise aujourd’hui sans motif si aucun bulletin ne couvre la date', async () => {
  await acteur('manager'); expect((await corriger({ jour:'2026-10-15', motif:null })).rows[0].revision).toBe(1)
 })
 it('protège aussi le jour même quand le bulletin est établi', async () => {
  await etablir(); await acteur('manager')
  expect((await echec(() => corriger({ jour:'2026-10-15', motif:null }))).message).toMatch(/Administrateur requis/)
 })

})
