import { describe, expect, it } from 'vitest'
import { choisirCasePartagee, shiftDepuisCasePartagee } from '../casePartageePlanning'

const ligne = (patch = {}) => ({ jour:'2028-02-28', actif:true, debut:'08:00', fin:'17:00', pause:false, pauseDebut:null, pauseFin:null, repriseGeneral:false, revision:'1', ...patch })
const choix = patch => choisirCasePartagee({ personnelle:null, generale:null, affectation:null, override:null, ...patch })
describe('case partagée et Planning existant', () => {
  it('privilégie la case personnelle puis l’ancienne affectation individuelle', () => {
    expect(choix({ personnelle:ligne(), generale:ligne({ debut:'09:00' }), affectation:{ use_custom_hours:true }, override:{} }).type).toBe('personnelle')
    expect(choix({ generale:ligne(), affectation:{ use_custom_hours:true } }).type).toBe('ancien')
    expect(choix({ generale:ligne(), override:{ isRest:true } }).type).toBe('ancien')
    expect(choix({ generale:ligne(), affectation:{ schedule_id:'m' } }).type).toBe('ancien')
    expect(choix({ generale:ligne(), affectation:{ schedule_id:'m', is_active:false } }).type).toBe('generale')
  })
  it('la reprise ignore l’ancienne affectation et suit le général, même vide', () => {
    const reprise = ligne({ actif:false, debut:null, fin:null, repriseGeneral:true })
    expect(choix({ personnelle:reprise, generale:ligne(), affectation:{ use_custom_hours:true }, override:{} })).toMatchObject({ type:'generale', reprise:true })
    expect(choix({ personnelle:reprise, affectation:{ use_custom_hours:true } })).toEqual({ type:'ancien_general' })
  })
  it('traduit les horaires et repos sans convertir une pause inconnue', () => {
    const c = choix({ personnelle:ligne({ debut:'22:00',fin:'06:00', pause:true, pauseDebut:'23:00', pauseFin:'00:00' }) })
    expect(shiftDepuisCasePartagee(c.case,c.type,'#333')).toMatchObject({ start_time:'22:00', end_time:'06:00', has_break:true, break_end:'00:00', variant:'nuit', color:'#333' })
    const repos = choix({ personnelle:ligne({ actif:false, debut:null, fin:null }) })
    expect(shiftDepuisCasePartagee(repos.case,repos.type)).toMatchObject({ isRest:true, label:'Repos' })
    expect(choix({ personnelle:ligne({ pause:null }) })).toEqual({ type:'indisponible' })
  })
})
