// ═══════════════════════════════════════════════════════════════════════════
//  ⏱️⚖️ LES DEUX CARTES DEVENUES MODALES
// ═══════════════════════════════════════════════════════════════════════════
//
//  Demande du 13/12/2026 : « ces cards doivent devenir des modales, des modales
//  à ouvrir avec chacun un bouton avec son icône ».
//
//  ⚠️ CE QUE CES TESTS TIENNENT, ET QUI N'EST PAS VISUEL :
//     1. les deux boutons existent, chacun avec SON icône, et un NOM écrit ;
//     2. la modale porte `role="dialog"` et `aria-modal` — donc le focus est
//        censé y rester, ce qu'un `<details>` replié ne faisait pas ;
//     3. le chiffre payé (les heures sup. hebdomadaires) reste VISIBLE sur le
//        bouton, hors de la modale ;
//     4. rien n'a été perdu : les textes de la carte sont dans la modale.
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import ModaleCalculHeuresSup, { BoutonCalcul } from '../ModaleCalculHeuresSup'
import ModaleDecompteHebdo, { BoutonDecompteHebdo } from '../ModaleDecompteHebdo'

const lire = (chemin) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')

const bareme = {
  source: 'pays', article: 'art. 147', seuilHebdo: 40,
  palier1Jusqua: 48, tauxPalier1: 12, tauxPalier2: 35,
}

const constat = {
  semaines: [{ lundi: '2026-12-07', heuresTravaillees: 4000, heuresSupp: 1200, palier1: 400, palier2: 800 }],
  total: { heuresSupp: 1200, palier1: 400, palier2: 800 },
}

it('⏱️ le bouton du calcul porte son icône ET son nom', () => {
  const html = renderToStaticMarkup(<BoutonCalcul onClick={() => {}} />)
  expect(html).toContain('<svg')                       // l'icône
  expect(html).toContain('Comment sont calculées les heures sup. ?')
  expect(html).toContain('aria-haspopup="dialog"')
})

it('⚖️ le bouton du décompte porte son icône, son nom, ET le chiffre payé', () => {
  const html = renderToStaticMarkup(
    <BoutonDecompteHebdo heuresSupp={1200} onClick={() => {}} />,
  )
  expect(html).toContain('<svg')
  expect(html).toContain('Décompte hebdomadaire')
  /*  ⚠️ CE CHIFFRE EST LA RAISON D'ÊTRE DU BOUTON : c'est la lecture qui est
      PAYÉE. L'enfermer dans la modale ferait d'un montant une information
      facultative. On vérifie qu'il est rendu dans une balise forte — donc
      visible — et non sa valeur, qui appartient au calcul, testé ailleurs. */
  expect(html).toMatch(/La règle appliquée en paie · <strong>[^<]+<\/strong>/)
})

it('les deux modales sont de vraies boîtes de dialogue', () => {
  const calcul = renderToStaticMarkup(
    <ModaleCalculHeuresSup bareme={bareme} pays="BJ" surFermer={() => {}} />,
  )
  expect(calcul).toContain('role="dialog"')
  expect(calcul).toContain('aria-modal="true"')

  const hebdo = renderToStaticMarkup(
    <ModaleDecompteHebdo
      constat={constat} bareme={bareme} pays="BJ" totalOvertime={4000}
      surFermer={() => {}}
    />,
  )
  expect(hebdo).toContain('role="dialog"')
  expect(hebdo).toContain('aria-modal="true"')
})

it('⚠️ rien n’a été perdu : les textes de la carte sont dans la modale', () => {
  const calcul = renderToStaticMarkup(
    <ModaleCalculHeuresSup bareme={bareme} pays="BJ" surFermer={() => {}} />,
  )
  //  les trois étapes, l'exemple chiffré, les règles du pays, les deux questions
  for (const texte of [
    'Temps travaillé', 'Seuil du planning', 'Dépassement',
    'pas les règles de votre entreprise', '1 h supplémentaire',
    '40 h', '12 %', '35 %',
    'Comment s’appliquent les majorations ?',
    'Et les dimanches et jours fériés ?',
  ]) {
    expect(calcul, texte).toContain(texte)
  }

  const hebdo = renderToStaticMarkup(
    <ModaleDecompteHebdo
      constat={constat} bareme={bareme} pays="BJ" totalOvertime={4000}
      surFermer={() => {}}
    />,
  )
  for (const texte of [
    'compte', 'à la semaine', 'art. 147', '07/12/2026', 'Total',
    'Écart entre les deux lectures',
  ]) {
    expect(hebdo, texte).toContain(texte)
  }
})

it('⚠️ le décompte vide le dit, au lieu de montrer un tableau sans ligne', () => {
  const html = renderToStaticMarkup(
    <ModaleDecompteHebdo
      constat={{ semaines: [], total: { heuresSupp: 0, palier1: 0, palier2: 0 } }}
      bareme={bareme} pays="BJ" totalOvertime={0} surFermer={() => {}}
    />,
  )
  expect(html).toContain('il n’y a pas de semaine à examiner')
  expect(html).not.toContain('<table')
})

it('⚠️ l’écran n’empile plus les cartes : les deux modales sont montées à la fin', () => {
  const src = lire('components/OvertimeDashboard.jsx')
  //  plus de carte dépliée dans le flux
  expect(src).not.toContain('OvertimeCalculationGuide')
  expect(src).not.toContain('className="ot-panel ot-hebdo"')
  //  les deux boutons dans une même rangée
  expect(src).toContain('className="mc-rangee"')
  expect(src).toContain('<BoutonCalcul')
  expect(src).toContain('<BoutonDecompteHebdo')
  //  une seule modale ouverte à la fois, dans un seul état
  expect(src).toContain("useState(null)")
  expect(src).toMatch(/modale === 'calcul'/)
  expect(src).toMatch(/modale === 'hebdo'/)
})
