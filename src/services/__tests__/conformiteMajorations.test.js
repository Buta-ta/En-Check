// src/services/__tests__/conformiteMajorations.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ L'ENTREPRISE NE PEUT PAS DESCENDRE SOUS LE PLANCHER DU PAYS
//
//  Décision du fondateur : « il faut d'abord appliquer les règles légales en
//  vigueur, l'entreprise ne pourra pas descendre en dessous ».
//
//  ⚠️ CE QUI ÉTAIT MESURÉ EN PRODUCTION (24/10/2026), avant ce fichier :
//    · `overtime_settings` acceptait `rate_major: 0.01` — la validation de
//      l'écran exigeait seulement « strictement positif » ;
//    · EN-NOUS        : rate_normal 15 %, rate_major 20 %, seuil 48 h
//    · Pharmacie B. G. : rate_normal 20 %, rate_major 20 %, seuil 40 h
//    · plancher béninois du 2e palier : 35 %
//  Les deux entreprises payaient donc 15 points sous le minimum légal, et
//  RIEN dans le produit ne le signalait.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'

import {
  messageNonConformite,
  planchersDuPays,
  reglagesEffectifs,
  verifierConformiteMajorations,
} from '../../lib/conformiteMajorations'

const DATE = '2026-10-24'

// ───────────────────────────────────────────────────────────────────────────
describe('le plancher vient du pays, pas des défauts du produit', () => {
  it('le Bénin exige 12 / 35 / 50 / 50', () => {
    const { disponible, planchers } = planchersDuPays({ pays: 'BJ', date: DATE })
    expect(disponible).toBe(true)
    expect(planchers).toEqual({
      palier1: 12,
      palier2: 35,
      dimanche: 50,
      ferie: 50,
    })
  })

  it('les défauts du moteur (25 / 50 / 100) ne sont PAS le plancher béninois', () => {
    //  Ces trois chiffres sont ceux du Code du travail français : les laisser
    //  passer pour un plancher ferait payer le Bénin à la française.
    const { planchers } = planchersDuPays({ pays: 'BJ', date: DATE })
    expect(planchers.palier1).not.toBe(25)
    expect(planchers.palier2).not.toBe(50)
    expect(planchers.ferie).not.toBe(100)
  })

  it('un pays non prouvé ne donne AUCUN plancher — il ne donne pas 0', () => {
    const { disponible, planchers, motif } = planchersDuPays({ pays: 'CM', date: DATE })
    expect(disponible).toBe(false)
    expect(planchers).toBeNull()
    expect(motif).toBeTruthy()
  })

  it('un pays absent ne donne aucun plancher', () => {
    expect(planchersDuPays({ pays: null }).disponible).toBe(false)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('la configuration réelle des deux entreprises est refusée', () => {
  it('EN-NOUS : 15 % / 20 % est sous le plancher du 2e palier', () => {
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_normal: 15, rate_major: 20, rate_sunday: 50, rate_holiday: 50 },
    })
    expect(r.disponible).toBe(true)
    expect(r.conforme).toBe(false)
    expect(r.manquements).toHaveLength(1)
    expect(r.manquements[0]).toMatchObject({
      cle: 'rate_major',
      saisi: 20,
      plancher: 35,
    })
  })

  it('Pharmacie Blanche Gomes : 20 % / 20 % est refusé de la même façon', () => {
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_normal: 20, rate_major: 20, rate_sunday: 100, rate_holiday: 100 },
    })
    expect(r.conforme).toBe(false)
    const cles = r.manquements.map((m) => m.cle)
    expect(cles).toContain('rate_major')
  })

  it('le message dit le chiffre saisi, le plancher, et quoi faire', () => {
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_major: 20 },
    })
    const texte = messageNonConformite(r.manquements[0])
    expect(texte).toContain('20')
    expect(texte).toContain('35')
    expect(texte).toContain('inférieur')
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('au-dessus du plancher, tout est permis', () => {
  it('une convention plus favorable passe', () => {
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_normal: 20, rate_major: 50, rate_sunday: 75, rate_holiday: 75 },
    })
    expect(r.conforme).toBe(true)
    expect(r.manquements).toHaveLength(0)
  })

  it('exactement au plancher, c’est conforme', () => {
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_normal: 12, rate_major: 35, rate_sunday: 50, rate_holiday: 50 },
    })
    expect(r.conforme).toBe(true)
  })

  it('un champ ABSENT du formulaire n’est pas un manquement', () => {
    //  La sauvegarde peut être partielle : ne toucher qu'un taux ne doit pas
    //  être refusé à cause des trois autres.
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_major: 40 },
    })
    expect(r.conforme).toBe(true)
  })

  it('un taux vide n’est pas un taux à 0 %', () => {
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_major: '' },
    })
    expect(r.conforme).toBe(true)
    expect(r.manquements).toHaveLength(0)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('un pays non tranché ne devient jamais une permission', () => {
  it('le Cameroun ne dit ni conforme ni non conforme — il dit « indisponible »', () => {
    const r = verifierConformiteMajorations({
      pays: 'CM',
      date: DATE,
      reglages: { rate_major: 1 },
    })
    expect(r.disponible).toBe(false)
    //  ⚠️ Surtout pas `conforme: true` : une absence de règle n'est pas un
    //  feu vert. C'est le piège que ce test verrouille.
    expect(r.conforme).toBe(false)
    expect(r.motif).toBeTruthy()
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('les taux effectivement appliqués ne descendent jamais', () => {
  it('un réglage sous le plancher est relevé, et le relèvement est DIT', () => {
    const { effectifs, releves } = reglagesEffectifs({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_normal: 15, rate_major: 20, rate_sunday: 100, rate_holiday: 100 },
    })
    expect(effectifs.rate_normal).toBe(15) // au-dessus de 12 : inchangé
    expect(effectifs.rate_major).toBe(35) // relevé de 20 à 35
    expect(releves).toEqual([{ cle: 'rate_major', de: 20, vers: 35 }])
  })

  it('un réglage conforme n’est pas touché', () => {
    const { effectifs, releves } = reglagesEffectifs({
      pays: 'BJ',
      date: DATE,
      reglages: { rate_normal: 20, rate_major: 50, rate_sunday: 75, rate_holiday: 75 },
    })
    expect(effectifs.rate_major).toBe(50)
    expect(releves).toHaveLength(0)
  })

  it('un pays non tranché ne relève RIEN — on ne corrige pas au hasard', () => {
    const { effectifs, releves, disponible } = reglagesEffectifs({
      pays: 'CM',
      date: DATE,
      reglages: { rate_major: 1 },
    })
    expect(disponible).toBe(false)
    expect(effectifs.rate_major).toBe(1)
    expect(releves).toHaveLength(0)
  })
})
