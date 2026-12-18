// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

const jeu = vi.hoisted(() => ({ lignes:[], badges:[], affectations:[], pauses:[], erreur:false, overtime:false }))
vi.mock('../../lib/supabase', () => {
  function chaine(data, error = null) {
    const q = {}
    for (const nom of ['select','eq','in','gte','lte','lt','order','range']) q[nom] = () => q
    q.then = (resolve,reject) => Promise.resolve({data,error,count:Array.isArray(data) ? data.length : null}).then(resolve,reject)
    q.catch = reject => q.then(x=>x,reject)
    return q
  }
  const client = {
    from: table => chaine(table === 'employees' ? [{ id:'emp',enterprise_id:'ent',first_name:'Ada',last_name:'Test',is_active:true,enterprises:{name:'Essai',module_planning:true,module_heures_supplementaires:jeu.overtime,timezone:'UTC',country_code:'BJ'} }]
      : table === 'employee_schedules' ? jeu.affectations : table === 'attendances' ? jeu.badges : []),
    rpc: (nom, args) => nom === 'encheck_planning_cases_lire'
      ? chaine(jeu.erreur ? null : { enterprise_id:args.p_enterprise,date_minimale:'2025-01-01',lignes:jeu.lignes },jeu.erreur ? {message:'refus'} : null)
      : nom === 'encheck_pauses_lire' ? chaine(jeu.pauses) : chaine([]),
    channel: () => ({ on() { return this },subscribe() { return this } }), removeChannel:()=>{},
  }
  return {supabase:client,supabaseEmployee:client,default:client}
})
vi.mock('../../contexts/ThemeContext',()=>({useTheme:()=>({darkMode:false,toggleTheme:()=>{}})}))
vi.mock('../../hooks/useVoyantCloche',()=>({default:()=>({})}))
vi.mock('../../hooks/useDirectPointages',()=>({default:()=>({etat:'desactive'})}))
vi.mock('../../hooks/useEmployeePayslipIndicators',()=>({default:()=>({entriesFor:()=>[]})}))
vi.mock('../../components/PointagesLoadingScreen',()=>({default:({onIntroDone})=><button onClick={onIntroDone}>Passer</button>}))
vi.mock('../../components/PointagesAfroTechSections',()=>({
  PointagesAnalyticsCharts:()=>null,PointagesCulturalHero:()=>null,PointagesExecutiveKpis:()=>null,
  PointagesLivePulseRibbon:()=>null,PointagesSlideOverDrawer:()=>null,
  PointagesPassportGrid:({pointages})=><pre data-testid="resultat">{JSON.stringify(pointages.map(p=>({schedule:p.scheduleInfo,total:p.totalSecondes,first:p.firstIn?.id,last:p.lastOut?.id,nuit:p.nuitRattachee,status:p.status,overtime:p.overtimeData})))}</pre>,
}))
import Pointages from '../Pointages'
import FeatureService from '../../services/featureService'
import HolidayService from '../../services/holidayService'

const jour='2025-01-06', veille='2025-01-05'
const ligne=(date,employee_id,extra={})=>({employee_id,jour:date,actif:true,debut:'08:00',fin:'16:00',pause:false,pauseDebut:null,pauseFin:null,repriseGeneral:false,revision:'1',...extra})
const badge=(id,type,time)=>({id,employee_id:'emp',enterprise_id:'ent',check_type:type,check_time:time,method:'pin'})
let node,root
async function attendre() { await vi.waitFor(()=>expect(node.querySelector('[data-testid="resultat"]')).not.toBeNull(),{timeout:5000}) }
async function afficher(date=jour) {
  await act(async()=>root.render(<MemoryRouter initialEntries={[`/?date=${date}&entreprise=ent`]}><Pointages casesPartageesInterne /></MemoryRouter>))
  await act(async()=>node.querySelector('button').click())
}
const resultat=()=>JSON.parse(node.querySelector('[data-testid="resultat"]').textContent)[0]
beforeEach(()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  localStorage.setItem('admin',JSON.stringify({id:'admin',role:'admin',enterprise_id:'ent'}))
  jeu.lignes=[];jeu.badges=[];jeu.affectations=[];jeu.pauses=[];jeu.erreur=false;jeu.overtime=false
  vi.spyOn(FeatureService,'hasFeature').mockImplementation(async()=>jeu.overtime)
  vi.spyOn(FeatureService,'getOvertimeSettings').mockResolvedValue({ daily_threshold:8,rate_normal:25,rate_major:50,include_weekends:true })
  vi.spyOn(FeatureService,'loadSchedules').mockResolvedValue([{id:'def',enterprise_id:'ent',is_default:true,is_active:true,work_days:[1,2,3,4,5,6,7],start_time:'07:00',end_time:'15:00',has_break:false}])
  vi.spyOn(HolidayService,'getHolidaysForRange').mockResolvedValue([])
  node=document.createElement('div');document.body.append(node);root=createRoot(node)
})
afterEach(async()=>{await act(async()=>root.unmount());node.remove();localStorage.clear();vi.restoreAllMocks()})

it('affiche la case personnelle et calcule les badges réels de la journée',async()=>{
  jeu.lignes=[ligne(jour,null),ligne(jour,'emp',{debut:'09:00',fin:'17:00'})]
  jeu.badges=[badge('in','in',`${jour}T09:00:00Z`),badge('out','out',`${jour}T17:30:00Z`)]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({schedule:{mode:'personal',startTime:'09:00',endTime:'17:00'},total:30600,first:'in',last:'out'})
})
it('rattache la sortie après minuit à la nuit et montre la fin de garde le lendemain',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'})]
  jeu.badges=[badge('in','in',`${veille}T22:00:00Z`),badge('out','out',`${jour}T06:00:00Z`)]
  await afficher(veille);await attendre()
  expect(resultat()).toMatchObject({schedule:{startTime:'22:00',endTime:'06:00'},total:28800,first:'in',last:'out'})
})
it('montre le repos personnel sans le remplacer par le général',async()=>{
  jeu.lignes=[ligne(jour,null),ligne(jour,'emp',{actif:false,debut:null,fin:null})]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({schedule:{mode:'none',label:'Repos prévu',startTime:null},total:0,status:'repos'})
})
it('le retour au général contourne une affectation personnelle historique',async()=>{
  jeu.lignes=[ligne(jour,null,{debut:'10:00',fin:'18:00'}),ligne(jour,'emp',{actif:false,debut:null,fin:null,repriseGeneral:true})]
  jeu.affectations=[{employee_id:'emp',is_active:true,use_custom_hours:true,custom_start_time:'07:00',custom_end_time:'15:00'}]
  await afficher();await attendre()
  expect(resultat().schedule).toMatchObject({mode:'enterprise',startTime:'10:00',endTime:'18:00'})
})
it('refuse la journée lorsque la lecture des cases échoue au lieu de montrer l’ancien horaire',async()=>{
  jeu.erreur=true
  await afficher()
  await vi.waitFor(()=>expect(node.textContent).toContain('Planning indisponible'),{timeout:5000})
  expect(node.querySelector('[data-testid="resultat"]')).toBeNull()
})

it('le lendemain une sortie de nuit ne crée pas une nouvelle journée travaillée',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'})]
  jeu.badges=[badge('in','in',`${veille}T22:00:00Z`),badge('out','out',`${jour}T06:00:00Z`)]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({total:0,status:'nuit_rattachee',nuit:{jourOrigine:veille,dureeSecondes:28800}})
})
it('le seuil journalier suit la durée datée même de nuit, sans appliquer l’ancien horaire',async()=>{
  jeu.overtime=true
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00',pause:true,pauseDebut:'01:00',pauseFin:'02:00'})]
  jeu.badges=[badge('in','in',`${veille}T22:00:00Z`),badge('out','out',`${jour}T07:00:00Z`)]
  await afficher(veille);await attendre()
  expect(resultat()).toMatchObject({total:32400,overtime:{contractualSeconds:25200,totalOvertimeSeconds:7200}})
})

it('déduit une pause réelle après minuit de la journée de nuit',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00',pause:true,pauseDebut:'01:00',pauseFin:'02:00'})]
  jeu.badges=[badge('in','in',`${veille}T22:00:00Z`),badge('out','out',`${jour}T06:00:00Z`)]
  jeu.pauses=[{id:'pause',employe_id:'emp',enterprise_id:'ent',jour,debut:`${jour}T01:00:00Z`,fin:`${jour}T02:00:00Z`,statut:'reelle',source:'pointee'}]
  await afficher(veille);await attendre()
  expect(resultat()).toMatchObject({total:25200,first:'in',last:'out'})
})
it('reprend la grille générale historique quand la case personnelle le demande',async()=>{
  jeu.lignes=[ligne(jour,'emp',{actif:false,debut:null,fin:null,repriseGeneral:true})]
  jeu.affectations=[{employee_id:'emp',is_active:true,use_custom_hours:true,custom_start_time:'09:00',custom_end_time:'17:00',custom_work_days:[1]}]
  await afficher();await attendre()
  expect(resultat().schedule).toMatchObject({mode:'enterprise',startTime:'07:00',endTime:'15:00'})
})

it('une garde fractionnée après minuit ne doit pas compter sur deux journées',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{actif:false,debut:null,fin:null})]
  jeu.badges=[badge('in1','in',`${veille}T22:00:00Z`),badge('out1','out',`${jour}T01:00:00Z`),badge('in2','in',`${jour}T02:00:00Z`),badge('out2','out',`${jour}T05:00:00Z`)]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({status:'nuit_rattachee',total:0,nuit:{dureeSecondes:21600,jourOrigine:veille}})
})
it('une deuxième entrée après 06 h reste dans la garde si la case se termine à 08 h',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'08:00'}),ligne(jour,'emp',{actif:false,debut:null,fin:null})]
  jeu.badges=[badge('in1','in',`${veille}T22:00:00Z`),badge('in2','in',`${jour}T06:10:00Z`),badge('out','out',`${jour}T08:00:00Z`)]
  await afficher(veille);await attendre()
  expect(resultat()).toMatchObject({first:'in1',last:'out',total:36000})
})
it('refuse deux cases qui revendiquent la même entrée de nuit au lieu de la compter deux fois',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{debut:'02:00',fin:'10:00'})]
  jeu.badges=[badge('in1','in',`${veille}T22:00:00Z`),badge('out1','out',`${jour}T01:00:00Z`),badge('in2','in',`${jour}T02:30:00Z`),badge('out2','out',`${jour}T05:00:00Z`)]
  await afficher()
  await vi.waitFor(()=>expect(node.textContent).toContain('Pointages nocturnes ambigus'),{timeout:5000})
  expect(node.querySelector('[data-testid="resultat"]')).toBeNull()
})

it('la garde fractionnée est entièrement comptée sur son jour de début',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{actif:false,debut:null,fin:null})]
  jeu.badges=[badge('in1','in',`${veille}T22:00:00Z`),badge('out1','out',`${jour}T01:00:00Z`),badge('in2','in',`${jour}T02:00:00Z`),badge('out2','out',`${jour}T05:00:00Z`)]
  await afficher(veille);await attendre()
  expect(resultat()).toMatchObject({status:'present',total:21600,first:'in1',last:'out2'})
})
it('une entrée à la fin exacte de la nuit appartient à la nouvelle case',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{debut:'06:00',fin:'14:00'})]
  jeu.badges=[badge('in1','in',`${veille}T22:00:00Z`),badge('out1','out',`${jour}T05:30:00Z`),badge('in2','in',`${jour}T06:00:00Z`),badge('out2','out',`${jour}T14:00:00Z`)]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({status:'present',total:28800,first:'in2',last:'out2'})
})
it('une entrée isolée pendant la nuit prévue de la veille ne devient pas silencieusement une journée civile',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{actif:false,debut:null,fin:null})]
  jeu.badges=[badge('in','in',`${jour}T02:00:00Z`),badge('out','out',`${jour}T05:00:00Z`)]
  await afficher()
  await vi.waitFor(()=>expect(node.textContent).toContain('Pointage nocturne sans entrée de la veille'),{timeout:5000})
  expect(node.querySelector('[data-testid="resultat"]')).toBeNull()
})

it('ne bloque pas une journée normale à cause d’une session nocturne terminée la veille',async()=>{
  const avantVeille='2025-01-04'
  jeu.lignes=[ligne(avantVeille,'emp',{debut:'22:00',fin:'06:00'}),ligne(veille,'emp',{actif:false,debut:null,fin:null}),ligne(jour,'emp',{debut:'08:00',fin:'16:00'})]
  jeu.badges=[badge('ancienne-entree','in',`${veille}T02:00:00Z`),badge('ancienne-sortie','out',`${veille}T05:00:00Z`),badge('in','in',`${jour}T08:00:00Z`),badge('out','out',`${jour}T16:00:00Z`)]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({total:28800,first:'in',last:'out',status:'present'})
})
it('ne masque pas une ambiguïté antérieure si une reprise rapide peut influencer le jour affiché',async()=>{
  const avantVeille='2025-01-04'
  jeu.lignes=[ligne(avantVeille,'emp',{debut:'22:00',fin:'06:00'}),ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{actif:false,debut:null,fin:null})]
  jeu.badges=[badge('in0','in',`${veille}T02:00:00Z`),badge('out0','out',`${veille}T17:00:00Z`),badge('in1','in',`${jour}T00:30:00Z`),badge('out1','out',`${jour}T05:00:00Z`)]
  await afficher()
  await vi.waitFor(()=>expect(node.textContent).toContain('Pointage nocturne sans entrée de la veille'),{timeout:5000})
})
it('deux nuits successives fermées gardent chacune leur propre journée',async()=>{
  jeu.lignes=[ligne(veille,'emp',{debut:'22:00',fin:'06:00'}),ligne(jour,'emp',{debut:'22:00',fin:'06:00'})]
  jeu.badges=[badge('in0','in',`${veille}T22:00:00Z`),badge('out0','out',`${jour}T06:00:00Z`),badge('in1','in',`${jour}T22:00:00Z`),badge('out1','out','2025-01-07T06:00:00Z')]
  await afficher();await attendre()
  expect(resultat()).toMatchObject({total:28800,first:'in1',last:'out1',nuit:{jourOrigine:veille,dureeSecondes:28800}})
})
