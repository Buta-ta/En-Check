/**
 * @vitest-environment jsdom
 *
 * 🧪 Le poste « risques professionnels » sur le bulletin
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Ce composant est né d'un dépassement de poids : `FichesPaie.jsx` a franchi
 * 2 000 lignes en recevant le poste de risques, et le test
 * `rapportsDureePaie.test.jsx` a refusé. Il avait raison — au-delà, la logique
 * sort de la page.
 *
 * Mais le déplacement ne doit RIEN changer au rendu, sauf la ligne nouvelle.
 * C'est ce que ces tests verrouillent.
 *
 * ⚠️ LA RÈGLE QUI COMPTE : quand le taux manque, le bulletin écrit
 *    « non renseigné » et le dit en rouge. Il n'écrit JAMAIS « 0 F ».
 *    Afficher zéro laisserait croire que l'entreprise ne paie rien, alors
 *    qu'elle paie un taux qu'on ignore. Sur EN-NOUS, l'écart atteint
 *    220 434 F/an.
 */

import { describe, it, expect, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { BlocFiscalBulletin } from '../BlocFiscalBulletin'

// jsdom applique les styles inline tels quels ; on ne teste pas le CSS.
const S = {
  taxGrid: {}, taxMini: {}, taxMiniLabel: {}, taxMiniValue: {},
}

const PALETTE = { rouge: 'rgb(194,59,43)', rouge11: 'rgba(194,59,43,0.18)', rouge3: 'rgba(194,59,43,0.2)' }

/** Normalise les espaces fines insécables de `fr-FR` (U+202F, U+00A0, U+2009). */
const NORMALISER = (s) => String(s).replace(/[\u00A0\u202F\u2009]/g, ' ')

let racine = null
let conteneur = null

function monter(row) {
  conteneur = document.createElement('div')
  document.body.appendChild(conteneur)
  racine = createRoot(conteneur)
  act(() => { racine.render(<BlocFiscalBulletin row={row} S={S} />) })
  return NORMALISER(conteneur.textContent)
}

function demonter() {
  if (racine) { act(() => racine.unmount()); racine = null }
  if (conteneur) { conteneur.remove(); conteneur = null }
}

/** Bulletin réel d'avril, taux de risques à 2 %. */
const BULLETIN_OK = {
  grossSalary: 239674,
  taux_risques_renseigne: true,
  ventilation: { risques: 4793, amo: 0 },
  taxation: {
    taxableIncome: 239000,
    tax: { totalTax: 21350, effectiveRate: 8.9 },
    contributions: { totalEmployee: 8628, totalEmployer: 36910 },
  },
}

describe('BlocFiscalBulletin — le poste de risques, visible sur le bulletin', () => {
  afterEach(demonter)

  // ── 1. LE TAUX EST CONNU : LE MONTANT S'AFFICHE
  it('1. taux renseigné : le montant des risques apparaît, au franc près', () => {
    const texte = monter(BULLETIN_OK)

    expect(texte).toContain('Risques professionnels')
    expect(texte).toContain('4 793')
    expect(texte).not.toContain('non renseigné')
  })

  // ── 2. ⭐ LE TAUX MANQUE : JAMAIS « 0 F »
  it('2. taux manquant : le bulletin dit « non renseigné », pas « 0 »', () => {
    const texte = monter({
      ...BULLETIN_OK,
      taux_risques_renseigne: false,
      ventilation: { risques: 0 },
    })

    expect(texte).toContain('non renseigné')
    // ⚠️ La contre-épreuve : la ligne risques ne doit PAS afficher 0.
    //    On cible ce qui suit le libellé, pas le texte entier.
    expect(texte).not.toMatch(/Risques professionnels\s*0\b/)
  })

  // ── 3. L'ALERTE EST LÀ, ET ELLE DIT QUOI FAIRE
  it('3. taux manquant : l\'alerte nomme la source et la fourchette légale', () => {
    const texte = monter({ ...BULLETIN_OK, taux_risques_renseigne: false })

    expect(texte).toMatch(/sous-estimé/i)
    expect(texte).toMatch(/CNSS/i)
    expect(texte).toMatch(/1 à 4/)
  })

  // ── 4. PAS D'ALERTE QUAND TOUT VA BIEN
  it('4. taux renseigné : aucune alerte rouge sur le bulletin', () => {
    const texte = monter(BULLETIN_OK)
    expect(texte).not.toMatch(/sous-estimé/i)
  })

  // ── 5. NON-RÉGRESSION : LES SIX POSTES D'ORIGINE SONT INTACTS
  it('5. les six lignes d\'origine restent affichées avec leurs chiffres', () => {
    const texte = monter(BULLETIN_OK)

    expect(texte).toContain('Revenu imposable')
    expect(texte).toContain('239 000')
    expect(texte).toContain('Net imposable')   // 239 674 − 8 628 = 231 046
    expect(texte).toContain('231 046')
    expect(texte).toContain('Impôt IRPP')
    expect(texte).toContain('21 350')
    expect(texte).toContain('Taux effectif')
    expect(texte).toContain('8.9%')
    expect(texte).toContain('Cotis. salariales')
    expect(texte).toContain('8 628')
    expect(texte).toContain('Cotis. patronales')
    expect(texte).toContain('36 910')
  })

  // ── 6. UN BULLETIN DÉGRADÉ NE FAIT PAS « NaN »
  it('6. données absentes : tiret, jamais « NaN » ni « undefined »', () => {
    const texte = monter({
      grossSalary: undefined,
      taxation: { taxableIncome: null, tax: {}, contributions: {} },
      ventilation: undefined,
    })

    expect(texte).not.toContain('NaN')
    expect(texte).not.toContain('undefined')
  })
})
