import { describe, it, expect } from 'vitest'
import {
  joursDepuisLecture,
  fraicheurDUneSource,
  fraicheurDesSources,
  phraseDeFraicheur,
  SEUIL_RELECTURE_JOURS,
  TONS,
} from '../fraicheurDeLaPreuve'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 192 — R7, L'ÂGE DE LA PREUVE
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ LE PIÈGE QUE CE FICHIER SURVEILLE : `null` N'EST PAS `0`.
//    Une source sans date de lecture ne doit JAMAIS ressortir comme « relue
//    aujourd'hui ». C'est l'erreur la plus facile à commettre et la plus
//    coûteuse : elle transforme une ignorance en preuve de fraîcheur.
// ═══════════════════════════════════════════════════════════════════════════

const REF = '2026-10-24'

describe('1. Compter les jours', () => {
  it('30 jours entre le 24 septembre et le 24 octobre', () => {
    expect(joursDepuisLecture('2026-09-24', REF)).toBe(30)
  })

  it('⚠️ le jour même vaut 0, pas null', () => {
    //  Une source relue aujourd'hui est fraîche. `null` dirait « on ne sait
    //  pas », et l'écran afficherait « âge inconnu » sur une relecture du jour.
    expect(joursDepuisLecture(REF, REF)).toBe(0)
  })

  it('une date de lecture DANS LE FUTUR → null, pas un nombre négatif', () => {
    expect(joursDepuisLecture('2026-12-01', REF)).toBeNull()
  })

  it('une date illisible → null', () => {
    expect(joursDepuisLecture('hier', REF)).toBeNull()
  })

  it('une date absente → null', () => {
    expect(joursDepuisLecture(null, REF)).toBeNull()
  })
})

describe('2. 🔴 `null` n’est PAS « zéro jour »', () => {
  it('sans date, le ton est « inconnu » — jamais « frais »', () => {
    const f = fraicheurDUneSource({ dateLecture: null, dateReference: REF })
    expect(f.jours).toBeNull()
    expect(f.ton).toBe(TONS.INCONNU)
    expect(f.texte).toContain('inconnue')
  })

  it('une date de lecture du jour est « frais »', () => {
    const f = fraicheurDUneSource({ dateLecture: REF, dateReference: REF })
    expect(f.jours).toBe(0)
    expect(f.ton).toBe(TONS.FRAIS)
  })

  it('une date illisible est « inconnu », pas « ancien »', () => {
    expect(fraicheurDUneSource({ dateLecture: 'le mois dernier', dateReference: REF }).ton)
      .toBe(TONS.INCONNU)
  })
})

describe('3. Le seuil d’un an', () => {
  it('365 jours : encore frais (le jour du anniversaire)', () => {
    const f = fraicheurDUneSource({ dateLecture: '2025-10-24', dateReference: REF })
    expect(f.jours).toBe(SEUIL_RELECTURE_JOURS)
    expect(f.ton).toBe(TONS.FRAIS)
  })

  it('366 jours : ancien', () => {
    const f = fraicheurDUneSource({ dateLecture: '2025-10-23', dateReference: REF })
    expect(f.jours).toBe(366)
    expect(f.ton).toBe(TONS.ANCIEN)
  })

  it('⚠️ le texte d’une source ancienne dit « non revérifiée »', () => {
    const f = fraicheurDUneSource({ dateLecture: '2024-08-01', dateReference: REF })
    expect(f.texte).toMatch(/non revérifiée/)
  })
})

describe('4. Plusieurs sources : c’est la plus ancienne qui décide', () => {
  const S = (d, r) => ({ dateLecture: d, reference: r })

  it('deux sources récentes et une vieille → « ancien »', () => {
    const f = fraicheurDesSources([
      S('2026-10-01', 'A'), S('2026-09-01', 'B'), S('2024-01-01', 'C'),
    ], { dateReference: REF })
    expect(f.ton).toBe(TONS.ANCIEN)
    expect(f.anciennes).toBe(1)
  })

  it('la plus ancienne est nommée dans la phrase', () => {
    const f = fraicheurDesSources([
      S('2026-10-01', 'Convention récente'),
      S('2024-01-01', 'Loi de 2017'),
    ], { dateReference: REF })
    expect(f.phrase).toContain('la plus ancienne')
  })

  it('le compte de sources est exact', () => {
    const f = fraicheurDesSources([S('2026-10-01'), S('2024-01-01'), S('2023-01-01')], { dateReference: REF })
    expect(f.total).toBe(3)
    expect(f.anciennes).toBe(2)
  })

  it('trois sources récentes → frais, et AUCUNE phrase alarmante', () => {
    const f = fraicheurDesSources([S('2026-10-01'), S('2026-09-01')], { dateReference: REF })
    expect(f.ton).toBe(TONS.FRAIS)
    expect(f.phrase).toBeNull()
  })

  it('aucune source → ton « aucune », et pas de phrase rassurante', () => {
    const f = fraicheurDesSources([], { dateReference: REF })
    expect(f.ton).toBe(TONS.AUCUNE)
    expect(phraseDeFraicheur(f)).toBeNull()
  })
})

describe('5. 🔴 Une seule date inconnue rend le TOUT inconnu', () => {
  const f = fraicheurDesSources([
    { dateLecture: '2026-10-01', reference: 'récente' },
    { dateLecture: null, reference: 'sans date' },
  ], { dateReference: REF })

  it('le ton est « inconnu », pas « frais »', () => {
    //  « 1 sur 2 relu » ne veut pas dire frais : il veut dire qu'on ne sait
    //  pas pour l'autre, donc qu'on ne sait pas pour le calcul.
    expect(f.ton).toBe(TONS.INCONNU)
  })

  it('le nombre d’inconnues est donné', () => {
    expect(f.inconnues).toBe(1)
    expect(f.phrase).toContain('1 des 2 sources')
  })

  it('« inconnu » passe AVANT « ancien » quand les deux existent', () => {
    const g = fraicheurDesSources([
      { dateLecture: null },
      { dateLecture: '2020-01-01' },
    ], { dateReference: REF })
    expect(g.ton).toBe(TONS.INCONNU)
  })
})

describe('6. Ce que le constat peut reprendre', () => {
  it('une fraîcheur fraîche ne produit pas de phrase', () => {
    const f = fraicheurDesSources([{ dateLecture: '2026-10-01' }], { dateReference: REF })
    expect(phraseDeFraicheur(f)).toBeNull()
  })

  it('une fraîcheur ancienne produit une phrase, et elle ne parle pas de retirer la règle', () => {
    const f = fraicheurDesSources([{ dateLecture: '2020-01-01' }], { dateReference: REF })
    const p = phraseDeFraicheur(f)
    expect(p).toContain('s’applique')
    expect(p).toContain('relecture')
    //  ⚠️ Le produit ne retire pas un droit parce qu'il est vieux.
    expect(p).not.toMatch(/retirée|supprimée|appliquée plus/)
  })
})
