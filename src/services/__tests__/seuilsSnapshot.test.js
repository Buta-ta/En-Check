import { describe, expect, it } from 'vitest'
import { lireSeuilsSnapshot } from '../../../supabase/preparations/horaires/seuilsSnapshot.js'
import { observerConfigurationPaysSnapshot } from '../../../supabase/preparations/horaires/configurationPaysSnapshot.js'

const ent = 'entreprise'
const ligne = (cle, valeur, enterprise_id = null) => ({ cle, valeur, enterprise_id, maj_le: '2027-01-01T00:00:00Z' })
const observation = () => ({ etat: 'configuration_actuelle_non_historisee', lignes: [ligne('appariement_heures', 16), ligne('garde_max_heures', 22), ligne('oubli_sortie_heures', 12), ligne('seuil_rebond_secondes', 60)] })

describe('seuils observés sans repli historique', () => {
  it('préfère la valeur entreprise au global, sans inventer de valeur', () => {
    const o = observation(); o.lignes.push(ligne('appariement_heures', 18, ent))
    expect(lireSeuilsSnapshot(o, ent)).toEqual({ etat: o.etat, valeurs: { appariementHeures: 18, gardeMaxHeures: 22, oubliSortieHeures: 12, seuilRebondSecondes: 60 }, sources: { appariementHeures: 'entreprise', gardeMaxHeures: 'global', oubliSortieHeures: 'global', seuilRebondSecondes: 'global' } })
    o.lignes = o.lignes.filter(l => l.cle !== 'seuil_rebond_secondes')
    expect(() => lireSeuilsSnapshot(o, ent)).toThrow('Seuils incomplets')
  })
  it('refuse une entreprise étrangère, les doublons, valeurs invalides et contradictions', () => {
    for (const mauvaiseLigne of [ligne('appariement_heures', 16, 'autre'), ligne('appariement_heures', 17), ligne('inconnue', 1)]) {
      const o = observation(); o.lignes.push(mauvaiseLigne)
      expect(() => lireSeuilsSnapshot(o, ent)).toThrow()
    }
    for (const valeur of ['16', null, -1, NaN, Infinity]) {
      const o = observation(); o.lignes[0].valeur = valeur
      expect(() => lireSeuilsSnapshot(o, ent)).toThrow()
    }
    for (const [cle, valeur] of [['oubli_sortie_heures', 17], ['garde_max_heures', 15], ['appariement_heures', 169], ['seuil_rebond_secondes', 604801]]) {
      const o = observation(); o.lignes.find(l => l.cle === cle).valeur = valeur
      expect(() => lireSeuilsSnapshot(o, ent)).toThrow('Seuils incohérents')
    }
    const o = observation(); o.lignes.push(ligne('appariement_heures', 'incorrect', ent))
    expect(() => lireSeuilsSnapshot(o, ent)).toThrow('Seuils invalides')
  })
})

describe('versions pays observées, non certifiées', () => {
  const config = () => ({ pays: 'BJ', etat: 'couverture_passee_non_certifiee', versions: [{ id: 'v1', version: '1.0', effective_date: '1970-01-01', tax_brackets: [], contributions: [], calculation_rules: {}, currency: 'XOF', source: null }] })
  it('ne transforme pas le remplissage 1970 en preuve de couverture', () => {
    expect(observerConfigurationPaysSnapshot(config(), '2027-01-06')).toEqual({ pays: 'BJ', etat: 'couverture_passee_non_certifiee', versions_lues: 1 })
    expect(observerConfigurationPaysSnapshot({ pays: null, etat: 'couverture_passee_non_certifiee', versions: [] }, '2027-01-06').versions_lues).toBe(0)
  })
  it('refuse dates impossibles ou futures, doublons et structures incorrectes', () => {
    for (const date of ['2027-02-29', '2027-01-07', '', null]) {
      const c = config(); c.versions[0].effective_date = date
      expect(() => observerConfigurationPaysSnapshot(c, '2027-01-06')).toThrow()
    }
    const c = config(); c.versions.push({ ...c.versions[0] })
    expect(() => observerConfigurationPaysSnapshot(c, '2027-01-06')).toThrow()
    expect(() => observerConfigurationPaysSnapshot({ ...config(), pays: null }, '2027-01-06')).toThrow()
    expect(() => observerConfigurationPaysSnapshot(config(), '2027-02-29')).toThrow()
  })
})
