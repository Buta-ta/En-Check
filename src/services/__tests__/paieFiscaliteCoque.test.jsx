// Legacy component-level chart/theme tests retained. Shell interactions are now tested in paieWorkspaceDom.test.jsx.
// ═══════════════════════════════════════════════════════════
// 💼 PAIE & FISCALITÉ — LA COQUE
//
// « Configuration fiscale » et « Fiches de paie » écrivaient le
// même enregistrement `payroll_settings` depuis deux écrans
// différents. La page unique /paie reprend le volet fiscal tel
// quel, et l'habille : bogolan, cartes KPI, graphiques, photos
// d'équipe et raccourcis vers les autres pages.
//
// Ce test garde ce qui a été demandé le 22/10 : ① des motifs
// africains différents de ceux des autres pages, ② les photos
// des salariés avec un repli sur les initiales, ③ les cartes
// KPI, ④ des graphiques sans dépendance nouvelle, ⑤ les
// boutons de raccourci (Planning, Pointages…).
// ═══════════════════════════════════════════════════════════

import { it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import PaieKpiCards, { totauxCotisations, tauxParTranche } from '../../components/PaieKpiCards'
import { BarresTranches, DonutParts, CarteGraphique } from '../../components/PaieGraphiques'
import { BogolanFriseSvg, BogolanPastilleSvg } from '../../components/BogolanMudclothSvg'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const lire = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const coque = lire('src/pages/PaieFiscalite.jsx')
const fiscale = lire('src/pages/ConfigurationFiscale.jsx')
const app = lire('src/App.jsx')
const paquet = JSON.parse(lire('package.json'))
const graphiques = lire('src/components/PaieGraphiques.jsx')

// ── 1. Une signature visuelle propre à cette page ────────────────────


it('2. deux frises posées côte à côte ne se volent pas leur motif', () => {
  const deux = renderToStaticMarkup(
    <div>
      <BogolanFriseSvg hauteur={10} />
      <BogolanFriseSvg hauteur={10} />
    </div>
  )
  const ids = deux.match(/pattern id="([^"]+)"/g) || []
  expect(ids.length).toBe(2)
  expect(new Set(ids).size).toBe(2)
})

it('3. chaque carte porte sa pastille bogolan', () => {
  const rangee = renderToStaticMarkup(
    <PaieKpiCards contributions={[]} tranches={[]} darkMode={false} />
  )
  // 4 cartes = 4 pastilles
  expect((rangee.match(/data-testid="paie-kpi/g) || []).length).toBe(5) // la rangée + 4 cartes
  expect((rangee.match(/<svg/g) || []).length).toBeGreaterThanOrEqual(4)
})

// ── 2. Les cartes KPI ────────────────────────────────────────────────

const COTISATIONS = [
  { id: 1, name: 'CNSS', calculation_method: 'percentage', rate_employee: 3.6, rate_employer: 4.8, is_active: true },
  { id: 2, name: 'IPRES', calculation_method: 'percentage', rate_employee: 2.4, rate_employer: 3.6, is_active: true },
  { id: 3, name: 'Mutuelle', calculation_method: 'fixed', fixed_amount: 5000, rate_employee: 0, rate_employer: 0, is_active: true },
  { id: 4, name: 'Ancienne', calculation_method: 'percentage', rate_employee: 9, rate_employer: 9, is_active: false },
]

const TRANCHES = [
  { id: 1, bracket_name: 'T1', bracket_order: 2, min_amount: 150000, tax_rate: 20, is_active: true },
  { id: 2, bracket_name: 'T2', bracket_order: 1, min_amount: 0, tax_rate: 0, is_active: true },
  { id: 3, bracket_name: 'T3', bracket_order: 3, min_amount: 400000, tax_rate: 35, is_active: false },
]

it('4. les totaux ne comptent que les cotisations en pourcentage, et seulement les actives', () => {
  const totaux = totauxCotisations(COTISATIONS)
  expect(totaux.salarial).toBeCloseTo(6, 5) // 3,6 + 2,4 — la mutuelle est forfaitaire
  expect(totaux.patronal).toBeCloseTo(8.4, 5) // 4,8 + 3,6
  expect(totaux.nbActives).toBe(2)
  expect(totaux.nbTotal).toBe(3) // la cotisation désactivée ne compte plus
})

it('5. le barème est remis dans l’ordre des tranches', () => {
  expect(tauxParTranche(TRANCHES)).toEqual([0, 20]) // la tranche inactive est laissée de côté
})

it('6. les quatre cartes affichent les bons chiffres', () => {
  const html = renderToStaticMarkup(
    <PaieKpiCards contributions={COTISATIONS} tranches={TRANCHES} darkMode={false} />
  )
  expect(html).toContain('data-testid="paie-kpi-cotisations"')
  expect(html).toContain('data-testid="paie-kpi-tranches"')
  expect(html).toContain('data-testid="paie-kpi-salarial"')
  expect(html).toContain('data-testid="paie-kpi-patronal"')
  expect(html).toContain('6') // part salariale
  expect(html).toContain('8,4') // part patronale, au format français
})

it('7. une configuration vide ne casse aucune carte', () => {
  const html = renderToStaticMarkup(<PaieKpiCards contributions={[]} tranches={[]} darkMode />)
  expect(html).toContain('aucune tranche définie')
  expect(html).not.toContain('NaN')
  expect(html).not.toContain('undefined')
})


// ── 3. Les graphiques, sans dépendance nouvelle ──────────────────────

it('9. les graphiques paie sont tracés à la main, recharts réservé au dashboard', () => {
  // Les graphiques PAIE / FISCALITÉ restent dessinés à la main en SVG —
  // aucune librairie de chart dans leurs fichiers.
  const IMPORT_CHART = /from\s+['"](recharts|chart\.js|d3[^'"]*|@nivo[^'"]*|apexcharts[^'"]*|victory[^'"]*)['"]/
  for (const source of [coque, fiscale, graphiques]) {
    expect(source).not.toMatch(IMPORT_CHART)
  }
  // recharts a été introduit pour la console analytique du dashboard
  // (maquette « Insighta », 11/11). Pour qu'il ne se propage pas au reste
  // de l'app, seul ce composant est autorisé à l'importer.
  const importeurs = []
  const balayer = (chemin) => {
    for (const entree of fs.readdirSync(path.join(ROOT, chemin), { withFileTypes: true })) {
      const complet = path.join(chemin, entree.name)
      if (entree.isDirectory()) { balayer(complet); continue }
      if (!/\.(jsx?|js)$/.test(entree.name)) continue
      if (fs.readFileSync(path.join(ROOT, complet), 'utf8').match(IMPORT_CHART)) {
        importeurs.push(complet)
      }
    }
  }
  balayer('src')
  expect(importeurs).toEqual(['src/components/DashboardKenteAnalytics.jsx'])
  // Et dans package.json, la seule librairie de chart tolérée est recharts,
  // portée par cette même console analytique.
  const deps = { ...paquet.dependencies, ...paquet.devDependencies }
  const chartDeps = Object.keys(deps).filter((nom) =>
    /recharts|chart\.js|^d3|nivo|apexcharts|victory/.test(nom))
  expect(chartDeps).toEqual(['recharts'])
  expect(graphiques).toContain('<svg')
  expect(graphiques).toContain('<circle')
  expect(graphiques).toContain('<polyline')
})

it('10. le barème se dessine : une barre par tranche active', () => {
  const html = renderToStaticMarkup(<BarresTranches tranches={TRANCHES} darkMode={false} />)
  expect(html).toContain('data-testid="paie-barres-tranches"')
  expect((html.match(/<div /g) || []).length).toBeGreaterThanOrEqual(2)
  expect(html).toContain('20 %')
  expect(html).toContain('0 %')
  expect(html).not.toContain('35 %') // tranche désactivée
})

it('11. sans tranche, le graphique le dit au lieu de tracer du vide', () => {
  const html = renderToStaticMarkup(<BarresTranches tranches={[]} darkMode />)
  expect(html).toContain('Aucune tranche à représenter')
})

it('12. l’anneau répartit bien les parts', () => {
  const html = renderToStaticMarkup(
    <DonutParts
      parts={[
        { libelle: 'Part salariale', valeur: 6, couleur: '#26734D' },
        { libelle: 'Part patronale', valeur: 8.4, couleur: '#6D28D9' },
      ]}
      darkMode
      centre="14,4 %"
      sousCentre="du salaire brut"
    />
  )
  expect(html).toContain('data-testid="paie-donut"')
  expect(html).toContain('14,4 %')
  expect(html).toContain('42 %') // 6 / 14,4
  expect(html).toContain('58 %') // 8,4 / 14,4
})

it('13. une carte de graphique garde son titre et son action', () => {
  const html = renderToStaticMarkup(
    <CarteGraphique titre="Barème" sousTitre="3 tranches" icone={{ couleur: '#9C5321' }} darkMode={false} action={<button>Profils</button>}>
      <p>contenu</p>
    </CarteGraphique>
  )
  expect(html).toContain('Barème')
  expect(html).toContain('3 tranches')
  expect(html).toContain('<button>Profils</button>')
  expect(html).toContain('contenu')
})


// ── 4. Les photos des salariés, avec repli ───────────────────────────



// ── 5. Le bandeau et les raccourcis ──────────────────────────────────




// ── 6. Le volet fiscal reste unique ──────────────────────────────────

it('20. la coque pilote les onglets du volet fiscal', () => {
  expect(fiscale).toContain('integre = false')
  expect(fiscale).toContain('ongletExterne')
  expect(fiscale).toContain('entrepriseIdForce')
  expect(coque).toContain('<ConfigurationFiscale')
  expect(coque).toContain('ongletExterne=')
  expect(coque).toContain('integre')
})

it('21. le volet intégré n’affiche ni son bandeau ni sa barre d’onglets', () => {
  expect(fiscale).toContain('{!integre && (')
  expect(fiscale).toContain("(!integre || activeTab === 'pays') && (")
  expect(fiscale).toContain("const activeTab = ongletExterne || ongletInterne")
})

it('22. l’ancienne route reste vivante et renvoie sur /paie', () => {
  expect(app).toContain('path="/paie"')
  expect(app).toContain('path="/configuration-fiscale" element={<Navigate to="/paie" replace />}')
  expect(app).toContain("import PaieFiscalite from './pages/PaieFiscalite'")
})


// ── 7. Les deux arbitrages laissés ouverts ───────────────────────────

it('24. le menu n’a plus qu’une entrée de paie', () => {
  const menu = lire('src/components/DashboardExperience.jsx')
  expect(menu).toContain("label: 'Paie & fiscalité'")
  expect(menu).toContain("path: '/paie'")
  expect(menu).not.toContain("path: '/configuration-fiscale'")
  expect(menu).not.toContain("path: '/fiches-paie'")
  // l'entrée reste ouverte tant qu'un des deux modules est vendu
  expect(menu).toContain('isSuperAdmin || moduleFichesPaie || moduleConfigFiscale')
})


// ── 8. Le motif se répète, il ne s'étire pas ─────────────────────────

it('26. la frise se répète au lieu de s’étirer sur toute la largeur', () => {
  const html = renderToStaticMarkup(<BogolanFriseSvg hauteur={14} />)
  // un viewBox de 40 unités étiré donnait deux chevrons géants
  expect(html).not.toContain('viewBox')
  expect(html).not.toContain('preserveAspectRatio')
  // le motif remplit toute la bande, en pixels
  expect(html).toContain('width="100%"')
  expect(html).toContain('height="100%"')
  expect(html).toMatch(/fill="url\(#bogolan-frise-[^)]+\)"/)
})


// ── 9. Étape 3 : les trois groupes, et une seule page ────────────────



it('30. /fiches-paie et /configuration-fiscale redirigent vers /paie', () => {
  const app = lire('src/App.jsx')
  expect(app).toContain('<Route path="/fiches-paie" element={<Navigate to="/paie?onglet=fiches" replace />} />')
  expect(app).toContain('<Route path="/configuration-fiscale" element={<Navigate to="/paie" replace />} />')
  // et le composant n'est plus monté directement
  expect(app).not.toMatch(/<FichesPaie\s*\/>/)
})


it('32. le verrou de module laisse entrer si un seul des deux modules est vendu', () => {
  const verrou = lire('src/components/VerrouOptions.jsx')
  expect(verrou).toContain("'/paie': ['module_fiches_paie', 'module_config_fiscale']")
  expect(verrou).toContain('const tousEteints')
  expect(verrou).toContain('etats.every((e) => e === false)')
  // l'ancienne adresse n'a plus d'interrupteur à elle : elle redirige
  expect(verrou).not.toContain("'/configuration-fiscale'")
  expect(verrou).not.toContain("'/fiches-paie'")
})



it('33 ter. le volet des bulletins est intégré sans son propre bandeau', () => {
  const fiches = lire('src/pages/FichesPaie.jsx')
  expect(fiches).toContain('export default function FichesPaie({ integre = false')
  expect(fiches).toContain('{!integre && (')
  expect(fiches).toContain('toggle') // deux appels : bandeau et onglets
  expect(fiches).toContain('className="pay-volet paie-page"')
  // et le décor de la page ne déborde plus sur le site
  expect(fiches).not.toContain('html, body, #root { background: #0A0A0F')
})

it('34. les couleurs du volet bulletins sont des jetons, pas des littéraux', () => {
  const styles = lire('src/styles/paieThemeBulletins.js')
  expect(styles).toContain('palettePaie')
  expect(styles).toContain('export function stylesBulletins')
  // une seule exception, expliquée dans le fichier : le papier de l'aperçu
  const sansPapier = styles.replace(/^.*signaturePreview:.*$/m, '')
  const litteraux = sansPapier.match(/#[0-9A-Fa-f]{6}\b|rgba\(\d/g) || []
  expect(litteraux, litteraux.join(', ')).toEqual([])
})

// ── 10. Étape 1 : plus de faux-semblants ─────────────────────────────

it('35. la devise d’un bulletin ne s’invente jamais', () => {
  const fiches = lire('src/pages/FichesPaie.jsx')
  // « || 'XAF' » faisait de toute entreprise une entreprise camerounaise
  expect(fiches).not.toContain("currency: settings.currency || 'XAF'")
  expect(fiches).toContain('CurrencyService.resolveCurrency({')
  expect(lire('src/lib/construireBulletinPaie.js')).toContain('currency: CurrencyService.resolveCurrency({ enterprise: enterpriseData, settings: payrollSettings })')
  expect(fiches).toContain('construireBulletinPaie(row,')
  // et l'envoi groupé s'arrête net plutôt que de produire un bulletin faux
  expect(lire('src/services/payrollDelivery.js')).toContain('if (!payload.currency')
})

// ── 02/12 : « Ces boutons-là ne sont pas lisibles » ──────────────────────

it('36. les deux boutons de pied de fenêtre se lisent, dans les deux thèmes', () => {
  const styles = lire('src/styles/paieThemeBulletins.js')

  //  Utilitaires de contraste WCAG.
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const contraste = (a, b) => {
    const x = lum(a), y = lum(b)
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }

  //  CE QUI ÉTAIT CASSÉ, et qui ne doit pas revenir :
  //   · « Annuler » écrivait `texteDoux` sur un voile à 4 % — 4,71:1 à peine,
  //     et le voile se composait sur le fond de la modale, pas sur le papier ;
  //   · « Enregistrer » portait un aplat ambre propre au volet des bulletins,
  //     étranger à la charte.
  expect(styles).not.toMatch(/primaryBtn: \{[^}]*p\.ambre/)
  expect(styles).not.toMatch(/modalCancelBtn: \{[^}]*background: p\.voile/)

  //  Les deux prennent maintenant les jetons de la maison.
  expect(styles).toMatch(/primaryBtn: \{[^}]*var\(--charte-aplat\)/)
  expect(styles).toMatch(/primaryBtn: \{[^}]*var\(--charte-blanc\)/)
  expect(styles).toMatch(/modalCancelBtn: \{[^}]*var\(--charte-encre\)/)

  //  Et le contrôle chiffré : les paires de la charte tiennent 4,5:1.
  const jetons = (nom) => {
    const m = lire('src/styles/tokens.css').match(new RegExp(`--charte-${nom}: (#[0-9A-Fa-f]{6})`))
    return m ? m[1] : null
  }
  expect(contraste(jetons('blanc'), jetons('aplat'))).toBeGreaterThanOrEqual(4.5)
  expect(contraste(jetons('encre'), jetons('surface'))).toBeGreaterThanOrEqual(4.5)
})

// ── 02/12 (2) : « Toujours la même chose » — les boutons du pied fiscal ──

it('37. cancelBtn et saveBtn portent une encre OPAQUE, jamais un voile', () => {
  const theme = lire('src/styles/paieTheme.js')
  const styles = lire('src/styles/paieThemeBulletins.js')

  //  LA CAUSE EXACTE de la capture du 02/12, telle qu'elle était écrite :
  //
  //    cancelBtn : color: p.contour     → rgba(93,66,39,0.22)
  //                background: p.voile3 → rgba(93,66,39,0.04)
  //    saveBtn   : color: p.overlayFond → rgba(35,25,17,0.45)
  //
  //  Mesuré sur l'image : 1,51:1 pour « Annuler », 2,55:1 pour
  //  « Enregistrer », et AUCUNE bordure (1,16:1 d'écart avec le fond).
  //  Un bouton doit se voir avant de se lire.
  const bloc = (nom) => {
    const debut = theme.indexOf(`${nom}: {`)
    return theme.slice(debut, theme.indexOf('},', debut))
  }
  const annuler = bloc('cancelBtn')
  const enregistrer = bloc('saveBtn')

  //  plus aucune valeur translucide en encre ou en fond
  expect(annuler).not.toMatch(/color:\s*p\.(contour|voile\d|overlayFond)/)
  expect(annuler).not.toMatch(/background(Color)?:\s*p\.voile\d/)
  expect(enregistrer).not.toMatch(/color:\s*p\.(overlayFond|contour|voile\d)/)

  //  et un contour qui les détache du papier
  expect(annuler).toContain('var(--charte-trait) solid var(--charte-encre)')
  expect(enregistrer).toContain('var(--charte-trait) solid var(--charte-encre)')

  //  La feuille a suivi la maquette D : coin carré, ombre dure, perforation.
  const contenu = bloc('modalContent')
  expect(contenu).toContain('borderRadius: 0')
  expect(contenu).toContain('8px 8px 0 0 var(--charte-encre)')
  //  et plus d'ombre floue de 60 px (C9)
  expect(contenu).not.toContain('0 20px 60px')

  //  Le sous-titre existe : la fenêtre dit de quoi elle parle.
  expect(theme).toContain('modalSousTitre')
  expect(theme).toContain('modalGlyphe')

  //  Enfin, la règle de fond : le papier de la charte et l'encre tiennent
  //  4,5:1. C'est la paire sur laquelle ces boutons s'appuient.
  const jetons = (nom) => {
    const m = lire('src/styles/tokens.css').match(new RegExp(`--charte-${nom}: (#[0-9A-Fa-f]{6})`))
    return m ? m[1] : null
  }
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const contraste = (a, b) => {
    const x = lum(a), y = lum(b)
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }
  expect(contraste(jetons('encre'), jetons('surface'))).toBeGreaterThanOrEqual(4.5)
  void styles
})

// ── 02/12 (3) : « on ne peut pas scroller » et « des écrits illisibles » ──

it('38. les libellés de cases se lisent, et la fenêtre peut défiler', () => {
  const theme = lire('src/styles/paieTheme.js')
  const interiors = lire('src/components/PaieInteriors.css')

  //  LES ÉCRITS ILLISIBLES. `p.contour` vaut rgba(93,66,39,0.22) : c'est un
  //  jeton de BORDURE. Posé en `color`, il donnait 1,43:1 sur le papier —
  //  les cases à cocher apparaissaient délavées. Un libellé est du texte.
  const caseBloc = theme.slice(theme.indexOf('checkboxLabel: {'), theme.indexOf('},', theme.indexOf('checkboxLabel: {')))
  expect(caseBloc).not.toContain('color: p.contour')
  expect(caseBloc).toContain("color: 'var(--charte-encre)'")

  //  LE DÉFILEMENT. Deux conditions, et il suffit d'en oublier une :
  //   · la feuille ne rétrécit pas (`flex: 0 0 auto`) — sinon elle s'écrase
  //     à la hauteur du voile et rogne son contenu ;
  //   · le fieldset peut défiler (`flex: 1 1 auto` + `min-height: 0`).
  //  `min-height: 0` est LA ligne qui manquait : sans elle, un enfant de
  //  flex prend la hauteur de son contenu et déborde au lieu de glisser.
  //  Il y a plusieurs `.pw-drawer` dans le fichier — on cible la DÉFINITION,
  //  celle qui commence en début de ligne et ouvre le bloc de la feuille.
  const debutDrawer = interiors.search(/^\.pw-drawer \{$/m)
  expect(debutDrawer).toBeGreaterThan(-1)
  const drawer = interiors.slice(debutDrawer, interiors.indexOf('}', debutDrawer) + 1)
  expect(drawer).toContain('flex: 0 0 auto')

  //  LE DÉFILEMENT NE SE RÈGLE PLUS À L'INTÉRIEUR.
  //  Deux modèles se sont succédé, et seul le second marche :
  //  faire défiler le voile, la feuille gardant sa hauteur naturelle.
  //  Le modèle « carcan intérieur » échouait parce qu'un conteneur flex qui
  //  CENTRE un enfant plus grand que lui déborde des deux côtés, et la zone
  //  défilable ne va que vers le bas.
  //  `.paie-page.pw-drawer-layer` apparaît plusieurs fois : on prend la
  //  DERNIÈRE définition, celle qui gagne dans la cascade.
  const voile = interiors.slice(
    interiors.lastIndexOf('.paie-page.pw-drawer-layer {'),
    interiors.indexOf('}', interiors.lastIndexOf('.paie-page.pw-drawer-layer {')),
  )
  expect(voile).toContain('overflow-y: auto')
  //  aucun centrage flex : c'est `margin: auto` qui centre, et il tombe à 0
  //  quand la place manque — c'est ce qui rend le haut atteignable.
  expect(voile).not.toContain('align-items: center')
  expect(voile).not.toContain('justify-content: center')

  //  et la feuille n'a plus de plafond, sans quoi il faudrait rogner
  expect(drawer).toContain('max-height: none')
  expect(drawer).toContain('margin: auto')

  //  Et la règle de fond sur l'encre : elle tient largement 4,5:1.
  const jeton = (nom) => {
    const m = interiors.match(new RegExp(`--charte-${nom}: (#[0-9A-Fa-f]{6})`))
      || theme.match(new RegExp(`--charte-${nom}: (#[0-9A-Fa-f]{6})`))
    return m ? m[1] : null
  }
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const jetons = (nom) => {
    const m = lire('src/styles/tokens.css').match(new RegExp(`--charte-${nom}: (#[0-9A-Fa-f]{6})`))
    return m ? m[1] : null
  }
  const contraste = (a, b) => {
    const x = lum(a), y = lum(b)
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }
  expect(contraste(jetons('encre'), jetons('surface'))).toBeGreaterThanOrEqual(10)
  void jeton
})
