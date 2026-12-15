import { describe, expect, it } from 'vitest'
import { nouveauChoixHoraire, preparerChoixHoraire } from '../choixHoraireFiche'
const context = { enterpriseId:'ent', employeeId:'emp', modeles:[{ id:'m', enterprise_id:'ent', is_active:true }, { id:'etranger', enterprise_id:'autre', is_active:true }], versionAttendue:7 }
const base = { ...nouveauChoixHoraire(), portee:'habituel', date:'2027-01-04' }
describe('préparation du choix horaire de la fiche', () => {
  it('ne préchoisit ni régime, ni date, ni heures, et attend une personne enregistrée', () => {
    expect(nouveauChoixHoraire()).toMatchObject({ mode:'', date:'', debut:'', fin:'', jours:[], pause:null })
    expect(preparerChoixHoraire(nouveauChoixHoraire(), {}).erreurs).toContain('Enregistrez d’abord la personne dans son entreprise.')
  })
  it('conserve explicitement le suivi du général sans affecter un modèle par défaut', () => {
    expect(preparerChoixHoraire({ ...base, mode:'general' }, context)).toEqual({ valide:true, erreurs:[], parametres:{ p_enterprise:'ent', p_employee:'emp', p_effet:'2027-01-04', p_portee:'habituel', p_mode:'general', p_modele:null, p_details:null, p_version_attendue:7 } })
  })
  it('limite un modèle précis à son entreprise et aux modèles actifs', () => {
    expect(preparerChoixHoraire({ ...base, mode:'modele', modeleId:'m' }, context).parametres.p_modele).toBe('m')
    expect(preparerChoixHoraire({ ...base, mode:'modele', modeleId:'etranger' }, context).valide).toBe(false)
    expect(preparerChoixHoraire({ ...base, mode:'modele' }, context).valide).toBe(false)
  })
  it('demande une pause explicite et accepte la nuit et une tolérance zéro', () => {
    const perso={ ...base, mode:'personnel', debut:'20:00', fin:'06:00', jours:[2,1], pause:true, pauseDebut:'23:30', pauseFin:'00:30', bascule:'04:00', tolerance:'0' }
    expect(preparerChoixHoraire(perso, context).parametres.p_details).toEqual({ debut:'20:00',fin:'06:00',jours:[1,2],pause:true,pause_debut:'23:30',pause_fin:'00:30',bascule:'04:00',tolerance_minutes:0 })
    expect(preparerChoixHoraire({ ...perso, pause:null }, context).valide).toBe(false)
    expect(preparerChoixHoraire({ ...perso, pauseDebut:'12:00', pauseFin:'13:00' }, context).valide).toBe(false)
    expect(preparerChoixHoraire({ ...perso, debut:'24:00' }, context).valide).toBe(false)
  })
  it('respecte la portée à une date et refuse une date ou un jour incohérents', () => {
    const choix = { ...base, mode:'personnel', portee:'jour', debut:'08:00', fin:'17:00', jours:[1], pause:false }
    expect(preparerChoixHoraire(choix,context).parametres.p_portee).toBe('jour')
    expect(preparerChoixHoraire({ ...choix, jours:[2] },context).valide).toBe(false)
    expect(preparerChoixHoraire({ ...choix, date:'2027-02-30' },context).valide).toBe(false)
  })
})
