// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import SuiviHeuresSupplementaires from '../SuiviHeuresSupplementaires'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const semaines = [
  {
    debut: '2026-12-14', fin: '2026-12-20', lundi_regle: '2026-12-14',
    heures: 42, depasse: false, depassement_heures: 0,
    joursEchues: 7, joursDansLaPeriode: 7, partielle: false, a_venir: false,
    regle_resolue: true, seuil_applique: 60, seuil_source: 'entreprise',
  },
  {
    debut: '2026-12-21', fin: '2026-12-27', lundi_regle: '2026-12-21',
    heures: 18, depasse: false, depassement_heures: 0,
    joursEchues: 2, joursDansLaPeriode: 7, partielle: true, a_venir: false,
    regle_resolue: true, seuil_applique: 60, seuil_source: 'entreprise',
  },
  {
    debut: '2026-12-28', fin: '2027-01-03', lundi_regle: '2026-12-28',
    heures: 0, depasse: false, depassement_heures: 0,
    joursEchues: 0, joursDansLaPeriode: 7, partielle: true, a_venir: true,
    regle_resolue: true, seuil_applique: 60, seuil_source: 'entreprise',
  },
]

const plafond = {
  disponible: true,
  aujourd_hui: '2026-12-23',
  semaines,
  seuils_par_semaine: semaines.map((semaine) => ({
    lundi_regle: semaine.lundi_regle,
    seuil: semaine.seuil_applique,
    source: semaine.seuil_source,
    resolu: true,
  })),
}

let host
let root

function texte() {
  return host.textContent.replace(/\s+/g, ' ').trim()
}

function bouton(libelle) {
  return host.querySelector(`button[aria-label="${libelle}"]`)
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('navigation des semaines sur la fiche collaborateur', () => {
  it('ouvre sur la semaine courante et garde le statut « Non vérifié » tant qu’elle est partielle', () => {
    act(() => root.render(<SuiviHeuresSupplementaires plafond={plafond} />))

    expect(texte()).toContain('Non vérifié')
    expect(texte()).toContain('Seuil d’alerte : 60 h / semaine')
    expect(texte()).toContain('Cette semaine — du 21 déc. au 27 déc.')
    expect(texte()).toContain('Vérification en fin de semaine.')
    expect(bouton('Semaine précédente').disabled).toBe(false)
    expect(bouton('Semaine suivante').disabled).toBe(false)
  })

  it('permet de vérifier la semaine précédente et annonce les bornes de navigation', () => {
    act(() => root.render(<SuiviHeuresSupplementaires plafond={plafond} />))

    act(() => bouton('Semaine précédente').click())

    expect(texte()).toContain('Vérifié')
    expect(texte()).toContain('Semaine dernière — du 14 déc. au 20 déc.')
    expect(texte()).toContain('42 h enregistrées')
    expect(texte()).toContain('aucun dépassement du seuil d’alerte')
    expect(bouton('Semaine précédente').disabled).toBe(true)
    expect(bouton('Semaine suivante').disabled).toBe(false)
  })

  it('garde une semaine sans règle non vérifiée sans la répéter dans la carte d’alerte', () => {
    const semainesSansRegle = semaines.map((semaine) => semaine.debut === '2026-12-21'
      ? { ...semaine, regle_resolue: false, seuil_applique: null, seuil_source: null, motif: 'aucune règle n’a pu être résolue pour ce lundi' }
      : semaine)
    const plafondSansRegle = {
      ...plafond,
      disponible: false,
      semaines: semainesSansRegle,
      seuils_par_semaine: semainesSansRegle.map((semaine) => ({
        lundi_regle: semaine.lundi_regle,
        seuil: semaine.seuil_applique,
        source: semaine.seuil_source,
        resolu: semaine.regle_resolue,
      })),
    }

    act(() => root.render(<SuiviHeuresSupplementaires plafond={plafondSansRegle} />))

    expect(texte()).toContain('Non vérifié')
    expect(texte()).toContain('La règle applicable à cette semaine n’a pas pu être résolue')
    expect(host.querySelector('.e360-alerte-hebdo')).toBeNull()
    expect(bouton('Semaine précédente').disabled).toBe(false)
  })

  it('ne montre jamais le résumé global quand plusieurs semaines restent sans verdict', () => {
    const semainesSansRegle = semaines.map((semaine) => ({
      ...semaine,
      regle_resolue: false,
      seuil_applique: null,
      seuil_source: null,
      motif: 'aucune règle n’a pu être résolue pour ce lundi',
    }))
    const plafondSansRegle = {
      ...plafond,
      disponible: false,
      semaines: semainesSansRegle,
      seuils_par_semaine: semainesSansRegle.map((semaine) => ({
        lundi_regle: semaine.lundi_regle,
        seuil: null,
        source: null,
        resolu: false,
      })),
    }

    act(() => root.render(<SuiviHeuresSupplementaires plafond={plafondSansRegle} />))

    expect(host.querySelector('.e360-alerte-hebdo')).toBeNull()
    expect(texte()).not.toContain('Contrôle hebdomadaire')
    expect(texte()).toContain('Non vérifié')
    expect(texte()).toContain('La règle applicable à cette semaine n’a pas pu être résolue')
  })

  it('ne laisse pas une alerte subsister quand ses heures et son indicateur se contredisent', () => {
    const semainesIncoherentes = semaines.map((semaine) => semaine.debut === '2026-12-21'
      ? { ...semaine, heures: 58, depasse: true, depassement_heures: 2 }
      : semaine)
    const plafondIncoherent = {
      ...plafond,
      semaines: semainesIncoherentes,
      seuils_par_semaine: semainesIncoherentes.map((semaine) => ({
        lundi_regle: semaine.lundi_regle,
        seuil: semaine.seuil_applique,
        source: semaine.seuil_source,
        resolu: true,
      })),
    }

    act(() => root.render(<SuiviHeuresSupplementaires plafond={plafondIncoherent} />))

    expect(texte()).toContain('Non vérifié')
    expect(texte()).toContain('Les heures, le seuil et le résultat calculé ne concordent pas')
    expect(host.querySelector('.e360-alerte-hebdo')).toBeNull()
    expect(texte()).not.toContain('Dépassement hebdomadaire')
  })

  it('navigue vers une semaine à venir sans la présenter comme vérifiée', () => {
    act(() => root.render(<SuiviHeuresSupplementaires plafond={plafond} />))

    act(() => bouton('Semaine suivante').click())
    act(() => bouton('Semaine suivante').click())

    expect(texte()).toContain('À venir')
    expect(texte()).toContain('Semaine suivante — du 28 déc. au 3 janv.')
    expect(texte()).not.toContain('Vérifié')
    expect(bouton('Semaine suivante').disabled).toBe(true)
  })
})
