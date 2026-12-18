import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { enregistrerCasesPlanning } from '../planningCases'
import { chargerCasesPointages, choisirCasePointages } from '../casesPointages'

const ent = '10000000-0000-0000-0000-000000000001'
const emp = '20000000-0000-0000-0000-000000000001'
const personne = { id:emp, enterprise_id:ent, enterprises:{ module_planning:true } }
let db, jour, veille, lendemain, client
const horaire = (date, extra = {}) => ({ jour:date, actif:true, debut:'08:00', fin:'16:00', pause:false, pauseDebut:null, pauseFin:null, repriseGeneral:false, revision:null, ...extra })
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create function current_admin_id() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_fiche_planning_autorise(e uuid,a text) returns boolean language sql as $$ select e='${ent}'::uuid $$;
    insert into enterprises values('${ent}','UTC',true,true);
    insert into employees values('${emp}','${ent}',true);`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
  const dates = (await db.query("select (current_date+9)::text veille,(current_date+10)::text jour,(current_date+11)::text lendemain")).rows[0]
  ;({ veille, jour, lendemain } = dates)
  client = { rpc: vi.fn(async (nom,args) => {
    try {
      const result = nom === 'encheck_planning_cases_lire'
        ? await db.query('select encheck_planning_cases_lire($1,$2,$3,$4) r',[args.p_enterprise,args.p_employees,args.p_debut,args.p_fin])
        : await db.query('select encheck_planning_cases_ecrire($1,$2,$3,$4) r',[args.p_enterprise,args.p_employee,args.p_jours,args.p_motif])
      return { data:result.rows[0].r, error:null }
    } catch (error) { return { data:null, error } }
  }) }
})
afterAll(async () => { await db?.close() })

describe('lecture des cases pour Pointages, préparatoire', () => {
  it('lit la veille, le jour et le lendemain depuis le stockage utilisé par Planning', async () => {
    await enregistrerCasesPlanning(client,{ enterpriseId:ent,jours:[horaire(veille,{ debut:'22:00',fin:'06:00' }),horaire(jour,{ debut:'09:00',fin:'17:00' })] })
    await enregistrerCasesPlanning(client,{ enterpriseId:ent,employeeId:emp,jours:[horaire(jour,{ debut:'10:00',fin:'18:00' })] })
    let lecture = await chargerCasesPointages(client,{ personnes:[personne],jour })
    const choix = date => choisirCasePointages(lecture,{ employeeId:emp,enterpriseId:ent,date })
    expect(lecture.dates.slice(1)).toEqual([veille,jour,lendemain])
    expect(lecture.datesBadges).toEqual([veille,jour,lendemain])
    expect(choix(veille)).toMatchObject({ type:'generale',case:{ debut:'22:00',fin:'06:00' } })
    expect(choix(jour)).toMatchObject({ type:'personnelle',case:{ debut:'10:00',fin:'18:00' } })
    expect(choix(lendemain)).toEqual({ type:'ancien' })
    await enregistrerCasesPlanning(client,{ enterpriseId:ent,employeeId:emp,jours:[horaire(jour,{ debut:'11:00',fin:'18:00',revision:'1' })] })
    lecture = await chargerCasesPointages(client,{ personnes:[personne],jour })
    expect(choix(jour)).toMatchObject({ type:'personnelle',case:{ debut:'11:00',revision:'2' } })
    expect(choisirCasePointages(lecture,{ employeeId:emp,enterpriseId:ent,date:veille,affectation:{ is_active:true,use_custom_hours:true } })).toEqual({ type:'ancien' })
    await enregistrerCasesPlanning(client,{ enterpriseId:ent,employeeId:emp,jours:[horaire(jour,{ actif:false,debut:null,fin:null,repriseGeneral:true,revision:'2' })] })
    lecture = await chargerCasesPointages(client,{ personnes:[personne],jour })
    expect(choisirCasePointages(lecture,{ employeeId:emp,enterpriseId:ent,date:jour,affectation:{ is_active:true,use_custom_hours:true } })).toMatchObject({ type:'generale', reprise:true,case:{ debut:'09:00' } })
    await enregistrerCasesPlanning(client,{ enterpriseId:ent,employeeId:emp,jours:[horaire(lendemain,{ actif:false,debut:null,fin:null })] })
    lecture = await chargerCasesPointages(client,{ personnes:[personne],jour })
    expect(choix(lendemain)).toMatchObject({ type:'personnelle',case:{ actif:false } })
  })
  it('ne consulte pas une entreprise dont Planning est désactivé', async () => {
    client.rpc.mockClear()
    const lecture = await chargerCasesPointages(client,{ personnes:[{...personne,enterprises:{module_planning:false}}],jour })
    expect(client.rpc).not.toHaveBeenCalled()
    expect(choisirCasePointages(lecture,{ employeeId:emp,enterpriseId:ent,date:jour })).toEqual({ type:'desactive' })
  })
  it('refuse une erreur, un périmètre invalide ou une option inconnue sans repli', async () => {
    await expect(chargerCasesPointages({ rpc:vi.fn().mockResolvedValue({data:null,error:{message:'refus'}}) },{ personnes:[personne],jour })).rejects.toThrow(/indisponible/)
    await expect(chargerCasesPointages(client,{ personnes:[{...personne,enterprises:{}}],jour })).rejects.toThrow(/indisponible/)
    await expect(chargerCasesPointages(client,{ personnes:[personne,personne],jour })).rejects.toThrow(/indisponible/)
    await expect(chargerCasesPointages(client,{ personnes:[],jour:'2027-02-29' })).rejects.toThrow(/indisponible/)
    const lecture = await chargerCasesPointages(client,{ personnes:[personne],jour })
    expect(() => choisirCasePointages(lecture,{employeeId:emp,enterpriseId:'autre',date:jour})).toThrow(/indisponible/)
    expect(() => choisirCasePointages(lecture,{employeeId:emp,enterpriseId:ent,date:'2020-01-01'})).toThrow(/indisponible/)
  })
})
