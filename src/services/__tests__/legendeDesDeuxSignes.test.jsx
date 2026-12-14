// src/services/__tests__/legendeDesDeuxSignes.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
//  LA LÉGENDE DES DEUX SIGNES — ce qui doit rester vrai
//
//  Demande du fondateur, 14/12/2026 : « mettre sous la même ligne que le bouton
//  de règles de calcul, une légende pour définir les icônes (balances
//  judiciaires et horloge) », avec le libellé qu'il a écrit lui-même :
//
//      [⚙ Règles de calcul]   ⚖ droit en vigueur · 🕐 le calcul expliqué
//
//  ⚠️ CES CONTRÔLES DÉFENDENT TROIS CHOSES QUE LA MISE EN PAGE PEUT DÉFAIRE
//     SANS QU'AUCUN AUTRE TEST NE BOUGE :
//       1. les MÊMES tracés que les signes de la liste — pas des approchants ;
//       2. le libellé EXACT, mot pour mot, tel qu'il l'a écrit ;
//       3. la légende s'éteint quand il n'y a rien à légender.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

import OvertimeDashboard from '../../components/OvertimeDashboard'

const BASE = {
  rows: [],
  dates: ['2026-12-10'],
  mode: 'daily',
  setMode() {},
  selectedDate: '2026-12-10',
  setDate() {},
  loading: false,
  error: null,
  retry() {},
  enterprises: [{ id: 'e1', country_code: 'BJ', currency: 'XOF', name: 'Akpé' }],
  enterpriseId: 'e1',
  setEnterprise() {},
  isSuperAdmin: false,
  canEdit: true,
  onSettings() {},
}

const UNE_LIGNE = [
  {
    employee: { id: 'a', full_name: 'Adjoa', matricule: 'M-1' },
    worked: 3600,
    overtime: 3600,
    days: [{ dateStr: '2026-12-10', worked: 3600, overtime: 3600 }],
  },
]

const rendu = (props = {}) =>
  renderToStaticMarkup(<OvertimeDashboard {...BASE} {...props} />)

/** Le bloc de la légende, isolé du reste de la page. */
const blocLegende = (html) => {
  const debut = html.indexOf('ot-legende')
  if (debut === -1) return ''
  const fin = html.indexOf('</p>', debut)
  return html.slice(debut, fin === -1 ? undefined : fin)
}

const sansBalises = (html) =>
  html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('la légende des deux signes', () => {
  it('⚠️ porte le libellé EXACT demandé — « droit en vigueur », « le calcul expliqué »', () => {
    //  Le fondateur a écrit ces mots. Les remplacer par « balance » et
    //  « horloge » reviendrait à nommer l'objet au lieu du sens — et c'est
    //  justement le sens qu'un lecteur ne peut pas deviner.
    const texte = sansBalises(blocLegende(rendu({ rows: UNE_LIGNE })))
    expect(texte).toContain('droit en vigueur')
    expect(texte).toContain('le calcul expliqué')
    //  Et le séparateur qu'il a écrit, pas un tiret de mon cru.
    expect(texte).toContain('·')
  })

  it('⚠️ dessine les MÊMES tracés que les signes de la liste, pas des approchants', () => {
    //  La balance et l'horloge existent en un seul endroit du dépôt. Si la
    //  légende dessinait sa propre balance (une icône de `lucide-react`, par
    //  exemple), l'écran montrerait deux formes pour un même sens.
    const html = rendu({ rows: UNE_LIGNE })
    const bloc = blocLegende(html)
    const balance = readFileSync('src/components/MarqueurDroit.jsx', 'utf8')
    const horloge = readFileSync('src/components/MarqueurCalcul.jsx', 'utf8')

    //  ⚖️ la balance : ses plateaux pleins, tracé signature du dépôt
    expect(balance).toContain('M1.9 7.2a2.6 2.6 0 0 0 5.2 0z')
    expect(bloc).toContain('M1.9 7.2a2.6 2.6 0 0 0 5.2 0z')
    //  🕐 l'horloge : le cercle de 8.4 et l'aiguille
    expect(horloge).toContain('M12 7.6v4.7l3.1 1.9')
    expect(bloc).toContain('M12 7.6v4.7l3.1 1.9')
  })

  it('⚠️ s’éteint quand il n’y a aucune journée à légender', () => {
    //  « Un signe qui s’affiche sans contenu est un signe qui ment »
    //  (`MarqueurCalcul`). Sans ligne de jour, il n’y a ni balance ni horloge
    //  à l’écran : la légende n’a plus rien à définir.
    expect(blocLegende(rendu({ rows: UNE_LIGNE }))).not.toBe('')
    expect(blocLegende(rendu({ rows: [] }))).toBe('')
  })

  it('⚠️ ne prend pas la place du bouton : le bouton reste là, et d’abord', () => {
    const html = rendu({ rows: UNE_LIGNE })
    const posBouton = html.indexOf('Règles de calcul')
    const posLegende = html.indexOf('ot-legende')
    expect(posBouton).toBeGreaterThan(-1)
    expect(posLegende).toBeGreaterThan(posBouton)
  })

  it('⚠️ la légende reste en retrait : pas de contour, pas de gras', () => {
    //  Le CSS est le seul endroit qui décide de son poids. Ces deux règles
    //  tiennent le contrat : ton atténué, taille micro — elle se lit, elle ne
    //  réclame pas le clic.
    const css = readFileSync('src/pages/HeuresSupplementaires.css', 'utf8')
    const bloc = css.slice(css.indexOf('.ot-legende {'))
    const regle = bloc.slice(0, bloc.indexOf('}'))
    expect(regle).toContain('--charte-taille-micro')
    expect(regle).toContain('--ot-muted')
    expect(regle).not.toContain('font-weight')
  })

  it('⚠️ l’icône ne se sépare jamais de son mot', () => {
    //  Si l’icône pouvait passer à la ligne seule, on lirait un signe sans
    //  légende juste au-dessus d’une légende sans signe — le défaut d’origine,
    //  revenu par la mise en page.
    const css = readFileSync('src/pages/HeuresSupplementaires.css', 'utf8')
    const bloc = css.slice(css.indexOf('.ot-legende-item {'))
    const regle = bloc.slice(0, bloc.indexOf('}'))
    expect(regle).toContain('display: inline-flex')
    expect(regle).toContain('white-space: nowrap')
  })
})
