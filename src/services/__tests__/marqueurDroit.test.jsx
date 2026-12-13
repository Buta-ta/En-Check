// src/services/__tests__/marqueurDroit.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
//  LE MARQUEUR DE DROIT — ce qui doit rester vrai
//
//  Ces contrôles ne jugent pas l'esthétique : ils empêchent la page de
//  retomber dans ce qu'elle était le 09/12/2026 — 609 mots de droit au-dessus
//  des chiffres, un article affiché deux fois, des `daily` en anglais dans une
//  colonne intitulée « Vous », et un bandeau vert qui contenait un écart.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

import ConformiteTempsTravail from '../../components/ConformiteTempsTravail'
import PanneauDroit, { sourcesDuDomaine, nomDuPays } from '../../components/PanneauDroit'
import { fichePays } from '../../data/pays'

const CONFIG = {
  rate_normal: 12,
  rate_major: 35,
  rate_sunday: 60,
  rate_holiday: 60,
  calculation_mode: 'daily',
  daily_threshold_major: 10,
}

const rendu = () => renderToStaticMarkup(<ConformiteTempsTravail pays="BJ" config={CONFIG} />)
const texteDe = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('la page ne redévient pas un mémoire', () => {
  it('⚠️ reste sous 150 mots — elle en faisait 609', () => {
    const mots = texteDe(rendu()).split(' ').length
    expect(mots).toBeLessThan(150)
  })

  it('⚠️ l’article n’est affiché QU’UNE fois par règle', () => {
    //  Le défaut d'origine : « (art. 147). (art. 147) », parce que la phrase
    //  du module portait déjà l'article et que l'écran l'ajoutait encore.
    const html = rendu()
    expect(html).not.toMatch(/\(art\. \d+\)\.\s*\(art\. \d+\)/)
  })

  it('⚠️ aucun mot de base de données dans la colonne « Vous »', () => {
    const t = texteDe(rendu())
    expect(t).not.toMatch(/\bdaily\b/)
    expect(t).not.toMatch(/\bweekly\b/)
    expect(t).toContain('journalier')
    expect(t).toContain('hebdomadaire')
  })

  it('⚠️ le nom du pays s’écrit en toutes lettres, pas en code ISO', () => {
    const html = rendu()
    expect(html).toContain('Bénin')
    expect(html).not.toContain('>BJ<')
  })

  it('⚠️ plus de « réglage(s) » : le pluriel automatique a disparu', () => {
    expect(texteDe(rendu())).not.toMatch(/\(s\)/)
  })

  it('le plafond journalier ne s’annonce pas comme un minimum', () => {
    const html = rendu()
    expect(html).toContain('Sous le plafond')
  })

  it('la ligne du décompte reste signalée comme un écart', () => {
    expect(rendu()).toContain('Écart')
  })
})

describe('le marqueur', () => {
  it('⚠️ porte une étiquette accessible : un marqueur muet est inutile', () => {
    const html = rendu()
    const boutons = html.match(/<button[^>]*aria-label="[^"]+"/g) || []
    expect(boutons.length).toBeGreaterThan(0)
  })

  it('⚠️ la balance apparaît sur TOUTES les lignes qui ont un article', () => {
    //  Un signe qui n'apparaît que sur les ennuis devient une alarme : on ne
    //  peut plus s'en servir pour expliquer une règle conforme.
    const html = rendu()
    const lignes = (html.match(/<tr[^>]*>/g) || []).length - 1 // moins l'en-tête
    const balances = (html.match(/class="md-racine md-[a-z]+ md-ton-aplat/g) || []).length
    //  Plus une pour le bouton « Voir le droit » de la bande de verdict.
    expect(balances).toBe(lignes + 1)
  })

  it('⏱️ l’horloge explique le calcul, sur les lignes qui en ont un', () => {
    const html = rendu()
    const horloges = (html.match(/class="md-racine md-[a-z]+ md-ton-texte/g) || []).length
    expect(horloges).toBeGreaterThan(0)
    expect(html).toContain('comment c’est calculé')
  })

  it('le pictogramme a des plateaux PLEINS — la leçon de l’essai à 12 px', () => {
    const source = readFileSync(new URL('../../components/MarqueurDroit.jsx', import.meta.url), 'utf8')
    const pleins = (source.match(/fill="currentColor"/g) || []).length
    expect(pleins).toBeGreaterThanOrEqual(3) // deux plateaux + le pivot
  })
})

describe('le panneau, et les textes du Bénin', () => {
  it('⚠️ lit les sources de la FICHE, ne les recopie pas', () => {
    const { sources } = sourcesDuDomaine('BJ', 'heures_supplementaires')
    const fiche = fichePays('BJ')
    expect(sources.length).toBeGreaterThan(0)
    for (const s of sources) {
      const officielle = fiche.sources.find(x => x.cle === s.cle)
      expect(officielle).toBeTruthy()
      //  La référence affichée est exactement celle de la fiche.
      expect(s.reference).toBe(officielle.reference)
    }
  })

  it('⚠️ chaque source porte son niveau de preuve, et ils diffèrent', () => {
    const { sources } = sourcesDuDomaine('BJ', 'heures_supplementaires')
    const parCle = Object.fromEntries(sources.map(s => [s.cle, s.apparence.mot]))
    expect(parCle.code_travail).toBe('Texte lu')
    expect(parCle.cct_2005).toBe('Lu partiellement')
  })

  it('aucune citation inventée : le panneau n’affiche pas de « extrait »', () => {
    const html = renderToStaticMarkup(
      <PanneauDroit titre="Décompte" pays="BJ" article="art. 147" verdict="Écart" surFermer={() => {}} />,
    )
    //  La fiche ne stocke pas le texte des articles : le panneau ne doit donc
    //  jamais fabriquer une phrase entre guillemets.
    expect(html).not.toMatch(/<p class="pd-extrait">« /)
  })

  it('⚠️ le titre des textes ne bégaie pas la préposition', () => {
    //  Défaut trouvé en relisant le panneau du 10/12 : la formule composait
    //  « les textes de » + « du Bénin » et imprimait « de du Bénin ».
    const html = renderToStaticMarkup(
      <PanneauDroit titre="Décompte" pays="BJ" article="art. 146" surFermer={() => {}} />,
    )
    expect(html).toContain('Ce que disent les textes du Bénin')
    //  ⚠️ « Décret » au singulier se dit bien « du Décret » : on ne cherche
    //  donc pas la suite « de du » n'importe où, mais la formule fautive
    //  elle-même, celle qui répétait la préposition et l'article du pays.
    expect(html).not.toContain('textes de du')
    expect(texteDe(html)).not.toMatch(/de du [A-ZÉ]/)
  })

  it('le nom du pays est lisible', () => {
    expect(nomDuPays('BJ')).toBe('Bénin')
    expect(nomDuPays('ZZ')).toBe('ZZ')
  })
})

describe('la charte', () => {
  const css = ['MarqueurDroit', 'PanneauDroit', 'ConformiteTempsTravail']
    .map(n => readFileSync(new URL(`../../components/${n}.css`, import.meta.url), 'utf8'))
    .join('\n')

  it('C1 — aucune couleur en dur', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })

  it('C9 — aucune ombre floue', () => {
    //  Une ombre est autorisée si son flou vaut 0.
    const ombres = css.match(/box-shadow:[^;]+;/g) || []
    for (const o of ombres) expect(o).toMatch(/\b0\s+0\b|0 0 0/)
  })

  it('C10 — les rayons restent dans le jeu', () => {
    const rayons = [...css.matchAll(/border-radius:\s*([^;]+);/g)].map(m => m[1].trim())
    const permis = ['var(--charte-rayon-champ)', 'var(--charte-rayon-carte)',
      'var(--charte-rayon-badge)', 'var(--charte-rayon-tuile)',
      'var(--charte-rayon-pilule)', '0']
    for (const r of rayons) {
      expect(permis.some(p => r.startsWith(p))).toBe(true)
    }
  })
})
