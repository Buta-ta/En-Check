/**
 * @vitest-environment jsdom
 *
 * 🧪 LE REGISTRE RELU — un choix sans son écart ne se contrôle pas
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Le simulateur ÉCRIT les décisions dans `payroll_rule_choices`. Rien ne les
 * RELISAIT. Un registre que personne ne lit n'est pas un registre.
 *
 * ⚠️ LA RÈGLE QUE CE FICHIER VERROUILLE
 *    Un choix affiché sans le montant de son écart est un choix qu'on ne peut
 *    pas juger. « 6 tranches » ne dit rien ; « 6 tranches, écart 0 F » dit
 *    qu'il ne change rien. L'écran doit porter les deux.
 *
 * ⚠️ ET CE QU'IL DOIT REFUSER DE MONTRER
 *    `lireChoix` renvoie AUSSI les recommandations par défaut, marquées
 *    `choisi: false`. Les afficher comme une décision de l'entreprise ferait
 *    dire au registre le contraire de la vérité : personne n'a rien décidé.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

const lireChoixMock = vi.fn()
const lireTauxRisquesMock = vi.fn()

vi.mock('../../services/simulateurPaieService', () => ({
  lireChoix: (...a) => lireChoixMock(...a),
  lireTauxRisques: (...a) => lireTauxRisquesMock(...a),
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false }),
}))

import { RegistreReglesPaie } from '../RegistreReglesPaie'

const NORMALISER = (s) => String(s).replace(/[\u00A0\u202F\u2009]/g, ' ')

let racine = null
let conteneur = null

async function monter() {
  conteneur = document.createElement('div')
  document.body.appendChild(conteneur)
  racine = createRoot(conteneur)
  await act(async () => {
    racine.render(<RegistreReglesPaie entrepriseId="ent-bj" />)
  })
  // Laisse les promesses de chargement se résoudre.
  await act(async () => { await Promise.resolve() })
  return NORMALISER(conteneur.textContent)
}

function demonter() {
  if (racine) { act(() => racine.unmount()); racine = null }
  if (conteneur) { conteneur.remove(); conteneur = null }
}

/** Ce que renvoie `lireChoix` : les recommandations + les vrais choix. */
const choixAvecDecision = {
  its_tranches: {
    valeur: '6',
    etat: 'usage',
    source: 'Usage constaté — aucun article cité',
    choisi: true,
    ecart_impot: 0,
    salaire_reference: 310433,
    mois_reference: 3,
  },
  its_base: {
    // ⚠️ `choisi: false` : c'est la RECOMMANDATION, pas une décision.
    valeur: 'brut',
    etat: 'sourcee',
    source: 'CGI art. 122-123',
    choisi: false,
  },
  vps_taux: {
    valeur: '4',
    etat: 'sourcee',
    source: 'Yoon / CCI',
    choisi: false,
  },
}

describe('RegistreReglesPaie — ce que l\'entreprise a décidé, avec les preuves', () => {
  beforeEach(() => {
    lireChoixMock.mockReset()
    lireTauxRisquesMock.mockReset()
  })
  afterEach(demonter)

  // ── 1. UN VRAI CHOIX S'AFFICHE AVEC SON ÉCART
  it('1. une décision s\'affiche avec son écart chiffré', async () => {
    lireChoixMock.mockResolvedValue(choixAvecDecision)
    lireTauxRisquesMock.mockResolvedValue({ taux: 2, renseigne: true })

    const texte = await monter()

    expect(texte).toContain('Barème de l\'ITS')
    expect(texte).toContain('6 tranches (40 %)')
    // Écart nul : il faut le DIRE, pas afficher « 0 ».
    expect(texte).toMatch(/écart 0 F : ce choix ne change rien/i)
    expect(texte).toContain('310 433')   // la référence de mesure
  })

  // ── 2. ⭐ UNE RECOMMANDATION N'EST PAS UNE DÉCISION
  it('2. une règle non choisie affiche « aucune décision enregistrée »', async () => {
    lireChoixMock.mockResolvedValue(choixAvecDecision)
    lireTauxRisquesMock.mockResolvedValue({ taux: 2, renseigne: true })

    const texte = await monter()

    // its_base et vps_taux ont choisi: false → deux « aucune décision ».
    const occurrences = (texte.match(/aucune décision enregistrée/gi) || []).length
    expect(occurrences).toBe(2)
    // Et leur libellé de recommandation ne doit PAS apparaître comme un choix.
    expect(texte).not.toMatch(/Base imposable de l'ITS\s*Brut fiscal/)
  })

  // ── 3. L'ÉCART NON NUL EST CHIFFRÉ
  it('3. un écart réel est chiffré en francs', async () => {
    lireChoixMock.mockResolvedValue({
      ...choixAvecDecision,
      vps_taux: {
        valeur: '2', etat: 'choisie', source: 'Décision interne',
        choisi: true, ecart_impot: 4794, salaire_reference: 239674,
      },
    })
    lireTauxRisquesMock.mockResolvedValue({ taux: 2, renseigne: true })

    const texte = await monter()
    expect(texte).toContain('écart 4 794 F')
  })

  // ── 4. LA SOURCE EST TOUJOURS CITÉE
  it('4. chaque décision porte sa source', async () => {
    lireChoixMock.mockResolvedValue(choixAvecDecision)
    lireTauxRisquesMock.mockResolvedValue({ taux: 2, renseigne: true })

    const texte = await monter()
    expect(texte).toMatch(/Source : Usage constaté/)
  })

  // ── 5. ⭐ LE TAUX DE RISQUES N'EST PAS UN CHOIX, ET L'ÉCRAN LE DIT
  it('5. le taux de risques est présenté comme attribué, jamais comme choisi', async () => {
    lireChoixMock.mockResolvedValue(choixAvecDecision)
    lireTauxRisquesMock.mockResolvedValue({ taux: 2, renseigne: true })

    const texte = await monter()
    expect(texte).toContain('la CNSS l\'attribue')
    expect(texte).toMatch(/Il ne se choisit donc pas ici/i)
    expect(texte).toContain('2 %')
  })

  // ── 6. LE TAUX MANQUANT EST UNE ALERTE, PAS UN VIDE
  it('6. taux non renseigné : le registre signale la sous-estimation', async () => {
    lireChoixMock.mockResolvedValue({})
    lireTauxRisquesMock.mockResolvedValue({ taux: null, renseigne: false })

    const texte = await monter()
    expect(texte).toContain('non renseigné')
    expect(texte).toMatch(/sous-estimé/i)
  })

  // ── 7. UN REGISTRE VIDE NE FAIT PAS CROIRE À UNE DÉCISION
  it('7. registre vide : trois « aucune décision », aucune invention', async () => {
    lireChoixMock.mockResolvedValue({})
    lireTauxRisquesMock.mockResolvedValue({ taux: null, renseigne: false })

    const texte = await monter()
    const occurrences = (texte.match(/aucune décision enregistrée/gi) || []).length
    expect(occurrences).toBe(3)
  })

  // ── 8. UNE PANNE DE LECTURE EST DITE, PAS MASQUÉE
  it('8. registre illisible : l\'erreur est affichée, pas avalée', async () => {
    lireChoixMock.mockRejectedValue(new Error('permission denied'))
    lireTauxRisquesMock.mockResolvedValue({ taux: null, renseigne: false })

    const texte = await monter()
    expect(texte).toMatch(/n'a pas pu être lu/i)
    expect(texte).toContain('permission denied')
  })

  // ── 9. UN ÉTAT INCONNU N'EST PAS PRÉSENTÉ COMME NORMAL
  it('9. un état hors des trois connus est signalé', async () => {
    lireChoixMock.mockResolvedValue({
      its_tranches: { valeur: '6', etat: 'bricolage', choisi: true, ecart_impot: 0 },
    })
    lireTauxRisquesMock.mockResolvedValue({ taux: 2, renseigne: true })

    const texte = await monter()
    expect(texte).toContain('état inconnu : bricolage')
  })
})
