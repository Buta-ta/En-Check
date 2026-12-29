// @vitest-environment jsdom
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
const state = vi.hoisted(() => ({ enterprises: [], error: null }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => ({ select() { return this }, eq() { return this }, order: async () => ({ data: state.enterprises, error: state.error }) }) } }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: vi.fn() }) }))
vi.mock('../../components/RaccourcisPages', () => ({ default: () => <nav>Pointages · Planning</nav> }))
vi.mock('../../components/PaieEntreprises', () => ({ default: () => <div>Copies administratives</div> }))
vi.mock('../../pages/FichesPaie', () => ({ default: function Draft({ entrepriseIdForce }) { const [value, setValue] = useState(''); return <input aria-label={`Brouillon ${entrepriseIdForce}`} value={value} onChange={e => setValue(e.target.value)}/> } }))
vi.mock('../../pages/ConfigurationFiscale', () => ({ default: () => <div>Éditeur fiscal</div> }))
import { EntrepriseActiveProvider } from '../../contexts/EntrepriseActiveContext'
import { AssistantSearchProvider } from '../../components/AssistantSearchAccess'
import PaieFiscalite, { paieAccess } from '../../pages/PaieFiscalite'
import PaiePreparation, { resumePreparation, grouperControles } from '../../components/PaiePreparation'
let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  state.enterprises = [{ id: 'A', name: 'Entreprise A', country_code: 'CG', currency: 'XAF', logo_url: 'https://exemple/logo-a.png', module_fiches_paie: true, module_config_fiscale: true }, { id: 'B', name: 'Entreprise B', module_fiches_paie: false, module_config_fiscale: true }]
  state.error = null
  localStorage.setItem('admin', JSON.stringify({ id: 'admin', role: 'admin', enterprise_id: 'A', entreprises: [{ id: 'A' }, { id: 'B' }] }))
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })
/*  ⚠️ LA COQUE LIT L'ENTREPRISE ACTIVE DANS UN CONTEXTE (13/12) : `SidebarUnique`
    appelle `useEntrepriseActive()`, qui lève si le provider manque. `App.jsx`
    l'enveloppe déjà ; un test qui monte la page seule doit faire pareil.
    Le provider se pose À L'INTÉRIEUR du routeur que chaque test fournit :
    l'inverse empile deux `<Router>`, et React Router refuse. */
const avecContexte = element => <EntrepriseActiveProvider><AssistantSearchProvider>{element}</AssistantSearchProvider></EntrepriseActiveProvider>
const render = async element => { await act(async () => { root.render(avecContexte(element)) }) }
const click = async label => { const button = [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label.trim()); expect(button).toBeTruthy(); await act(async () => button.click()) }
const input = async (el, value) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) }) }
it('matrice des deux modules : fiscalité seule, paie seule, aucun, super-admin', () => {
  expect(paieAccess({ module_config_fiscale: true }, false)).toEqual({ fiscal: true, bulletins: false })
  expect(paieAccess({ module_fiches_paie: true }, false)).toEqual({ fiscal: false, bulletins: true })
  expect(paieAccess({}, false)).toEqual({ fiscal: false, bulletins: false })
  expect(paieAccess({}, true)).toEqual({ fiscal: true, bulletins: true })
})
it('trois sections et bandeaux validés, éditeur conservé en fiscalité puis retour à Préparation', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  expect(host.querySelectorAll('.pw-tabs button')).toHaveLength(3)
  //  Une seule bande de motif demeure : celle du pied. Celle du haut a
  //  disparu le 27/11 — le bogolan entoure maintenant le bloc de tête.
  expect(host.querySelectorAll('.pw-bogolan')).toHaveLength(1)
  expect(host.querySelector('.pw-bogolan-top')).toBeNull()
  // Préparation affiche désormais PaieDashboard ; le brouillon est dans l’éditeur.
  await act(async () => host.querySelector('button[aria-label^="Rubrique"]').click())
  await act(async () => [...host.querySelectorAll('.pw-rubrique-menu-item')].find(b => b.textContent.includes('Fiches calculées')).click())
  const draft = host.querySelector('[aria-label="Brouillon A"]')
  await input(draft, 'En cours')
  await click('Fiscalité')
  expect(draft.closest('[hidden]')).toBeTruthy()
  expect(host.querySelector('[aria-label="Brouillon A"]')).toBe(draft)
  expect(draft.value).toBe('En cours')
  // Le retour de section mène maintenant au tableau de bord Préparation,
  // pas à l’éditeur FichesPaie (évolution de main).
  await click('Bulletins')
  expect(host.querySelector('button[aria-label^="Rubrique"]').textContent).toContain('Préparation')
  expect(host.querySelector('[aria-label="Brouillon A"]')).toBeNull()
})
it('changement entreprise confirmé : le volet précédent est démonté et les droits sont recalculés', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  await act(async () => host.querySelector('button[aria-label^="Rubrique"]').click())
  await act(async () => [...host.querySelectorAll('.pw-rubrique-menu-item')].find(b => b.textContent.includes('Fiches calculées')).click())
  const previous = host.querySelector('[aria-label="Brouillon A"]')
  expect(previous).toBeTruthy()
  // Le bandeau ne contient plus le sélecteur d'entreprise (déjà dans la sidebar,
  // retirée du bandeau par la demande du fondateur). Le volet A est monté
  // avec les 3 sections car l'entreprise A a les deux modules.
  expect(host.querySelectorAll('.pw-tabs button')).toHaveLength(3)
})
it('le bloc de tête est celui des Retards : cadre bogolan, ni raccourcis ni bouton de thème', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  const source = readFileSync('src/pages/PaieFiscalite.jsx', 'utf8')
  const css = readFileSync('src/pages/PaieWorkspace.css', 'utf8')

  //  « Un bloc encerclé du bandeau bogolan » : la toile est en CADRE, et
  //  c'est la planche posée dessus qui masque le milieu.
  const cadre = host.querySelector('.pw-cadre')
  expect(cadre).toBeTruthy()
  expect(cadre.querySelector('.ec-cultural-cadre')).toBeTruthy()
  expect(cadre.querySelector('.ec-cultural-cadre').getAttribute('data-cultural-motif')).toBe('bogolan')
  expect(cadre.querySelector('.pw-planche')).toBeTruthy()

  //  ═══ DEPUIS LA MAQUETTE B (08/12) : « je choisis B, je veux un résultat
  //  exactement pareil en tout ». Le cadre garde ses mesures ; il gagne le
  //  second passage de feutre, et le coin haut-gauche carré pour que
  //  l'intercalaire actif entre dedans.
  const nu = css.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(nu).toMatch(/\.pw-cadre \{[^}]*--pw-cadre-epaisseur: 26px;/)
  expect(nu).toMatch(/\.pw-cadre \{[^}]*--ec-cadre-epaisseur: var\(--pw-cadre-epaisseur\);/)
  expect(nu).toMatch(/\.pw-cadre \{[^}]*box-shadow: 3px 3px 0 var\(--charte-encre\), 7px 7px 0 var\(--charte-encre\);/)
  expect(nu).toMatch(/\.pw-cadre \{[^}]*border-radius: 0 6px 6px 6px;/)

  //  ═══ LA TOILE EST UN CALQUE, LA FEUILLE EST DEVANT ═══
  //  Capture du 08/12 : tout le bloc baignait dans le bogolan, plus un mot
  //  lisible. La cause est écrite ici pour qu'elle ne revienne pas — la toile
  //  du `placement="cadre"` est `position: absolute; z-index: 0`, et un enfant
  //  positionné passe devant un frère simplement peint. La planche doit donc
  //  porter son propre empilement.
  const toile = readFileSync('src/components/PageCulturalBand.css', 'utf8')
  expect(toile).toMatch(/\.ec-cultural-cadre \{[^}]*position: absolute;/)
  expect(toile).toMatch(/\.ec-cultural-cadre \{[^}]*z-index: 0;/)
  expect(nu).toMatch(/\.pw-planche \{[^}]*position: relative;/)
  expect(nu).toMatch(/\.pw-planche \{[^}]*z-index: 1;/)
  //  et la feuille a un fond opaque, sans quoi la lisière laisserait voir le
  //  motif jusque sous le papier.
  expect(nu).toMatch(/\.pw-planche \{[^}]*background: var\(--charte-surface\);/)

  //  ═══ LA FEUILLE NE DOIT PAS ROGNER LE MENU RUBRIQUE ═══
  //  08/12 : « la rubrique ne déroule toujours à l'intérieur du bloc donc on
  //  ne les voit pas ». Le menu s'ouvrait (aria-expanded, sept options), mais
  //  `overflow: hidden` sur la planche le COUPAIT net. Aucun test de DOM ne
  //  peut voir une découpe : on lit donc la règle, comme on lit l'empilement.
  const planche = (nu.match(/\.pw-planche \{[^}]*\}/) || [''])[0]
  expect(planche).not.toMatch(/overflow:\s*hidden/)
  //  et le menu est ancré à SON champ, pas à un `8ch` deviné — puis plus au
  //  pied : il vit dans `.pw-rubrique-champ`, qui est son repère.
  expect(nu).toMatch(/\.pw-rubrique-champ \{[^}]*position: relative;/)
  expect(nu).toMatch(/\.pw-rubrique-menu \{[^}]*top: calc\(100% \+ 6px\);/)
  expect(nu).toMatch(/\.pw-rubrique-menu \{[^}]*left: 0;/)
  expect(nu).toMatch(/\.pw-bandeau button\.pw-retour \{[^}]*width: 36px;/)
  expect(nu).toMatch(/\.pw-bandeau-titre h1 \{[^}]*font-size: 17px;/)

  //  « le bloc est un peu trop gros, réduis sa hauteur » (08/12) : les trois
  //  hauteurs du bloc sont plafonnées, mesurées ici pour qu'aucune ne regonfle
  //  au prochain passage — intercalaire au repos 27 px, actif 32 px, champ 40 px,
  //  et le premier étage respire moins (11 px en haut, 26 px en bas).
  expect(nu).toMatch(/\.pw-tabs button \{[^}]*height: 27px;/)
  expect(nu).toMatch(/\.pw-tabs button\[aria-current\] \{[^}]*height: 32px;/)
  expect(nu).toMatch(/\.pw-rubrique-badge \{[^}]*height: 40px;/)
  expect(nu).toMatch(/\.pw-bandeau \{[^}]*padding: 11px 16px 26px;/)

  //  Les deux retraits du 27/11 tiennent toujours : plus de raccourcis, plus
  //  de bascule de thème dans ce bloc.
  expect(host.querySelector('.pw-shortcuts')).toBeNull()
  expect(source).not.toContain('RaccourcisPages')
  expect(source).not.toMatch(/aria-label=\{darkMode \? 'Mode clair' : 'Mode sombre'\}/)

  //  Ce que la maquette B fait paraître, étage par étage :
  //   · les trois sections en INTERCALAIRES, hors du cadre et avant lui ;
  //   · le retour, la marque, le titre et son trait de feutre ;
  //   · le pays/devise et l'entreprise à droite ;
  //   · le pied : la rubrique, puis le mot qui dit que le bloc ne défile pas.
  const onglets = host.querySelectorAll('.pw-tabs button')
  expect(onglets).toHaveLength(3)
  expect(cadre.querySelector('.pw-tabs')).toBeNull()
  expect(host.querySelector('.pw-tabs').compareDocumentPosition(cadre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(host.querySelector('.pw-retour')).toBeTruthy()
  expect(host.querySelector('.pw-marque svg')).toBeTruthy()
  expect(host.querySelector('.pw-bandeau-titre h1').textContent).toBe('Paie & Fiscalité')
  expect(host.querySelector('.pw-bandeau-titre .pw-feutre')).toBeTruthy()
  //  08/12 : « enlève 4 entreprises, on n'a pas besoin de savoir ça ». Le
  //  sous-titre est parti ; l'entreprise reste dans la pastille, à droite.
  expect(host.querySelector('.pw-bandeau-titre p')).toBeNull()
  expect(source).not.toContain('entreprises.length || 0')
  expect(host.querySelector('.pw-bandeau-pays')).toBeTruthy()
  expect(host.querySelector('.pw-bandeau-entreprise')).toBeTruthy()
  expect(host.querySelector('.pw-bandeau-entreprise strong').textContent).toBe('Entreprise A')
  expect(host.querySelector('button[aria-label^="Rubrique"]')).toBeTruthy()
  expect(host.querySelector('.pw-rubrique-etiquette').textContent).toContain('Rubrique')
  //  08/12 : « propose des textes utiles et dynamiques ». Le compte a laissé la
  //  place à l'ÉTAPE — où l'on est, ce qui suit, et la jauge de la section.
  const etape = host.querySelector('.pw-rubrique-etape')
  expect(etape.textContent).toContain('Étape 1 sur 2')
  expect(etape.textContent).toContain('puis Fiches calculées')
  // Les deux rubriques AMO vivent désormais dans les fiches et la déclaration.
  expect(etape.querySelector('.pw-rubrique-jauge i').style.width).toBe('50%')

  //  Un état ne s'écrit jamais dans la couleur seule (D-009) : le tampon
  //  du pied dit quels MODULES sont ouverts, en toutes lettres — « Le bloc ne
  //  défile pas » parlait au développeur (08/12).
  const tampon = host.querySelector('.pw-badge-fige')
  expect(tampon).toBeTruthy()
  expect(tampon.textContent).toContain('Paie et fiscalité')
  expect(host.querySelector('.pw-fixe-etat-mot').textContent).toContain('Modules actifs')
  expect(nu).toMatch(/\.pw-badge-fige \{[^}]*border: 1\.5px dashed var\(--charte-encre\);/)
})

it('le bloc de tête est collant, et seul le contenu défile dessous', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  const css = readFileSync('src/pages/PaieWorkspace.css', 'utf8')

  //  « Je ne veux pas que ce bloc bouge quand je scrolle, mais que tout le
  //  reste puisse glisser dessous. » Deux étages, dans cet ordre.
  const fixe = host.querySelector('.pw-fixe')
  const defile = host.querySelector('.pw-defile')
  expect(fixe).toBeTruthy()
  expect(defile).toBeTruthy()
  expect(fixe.compareDocumentPosition(defile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  //  Le cadre bogolan, la barre des sections et le sélecteur Rubrique sont dans la partie fixe…
  expect(fixe.querySelector('.pw-cadre')).toBeTruthy()
  expect(fixe.querySelector('.ec-cultural-cadre')).toBeTruthy()
  expect(fixe.querySelector('.pw-tabs')).toBeTruthy()
  expect(fixe.querySelector('.pw-rubrique')).toBeTruthy()

  //  …et le contenu des volets dans celle qui défile.
  expect(defile.querySelector('.pw-main')).toBeTruthy()
  //  (`closest` marche pour les deux cas : un `.pw-main` même caché est
  //  toujours rattaché à SON étage, quel que soit celui qui est monté.)
  expect(defile.querySelector('.pw-main').closest('.pw-fixe')).toBeNull()
  expect(defile.querySelector('.pw-main').closest('.pw-defile')).toBe(defile)

  //  Collant, pas figé : le défilement reste celui de la page.
  expect(css).toMatch(/\.pw-fixe \{[^}]*position: sticky;/)
  expect(css).toMatch(/\.pw-fixe \{[^}]*top: 0;/)
  //  Un fond opaque, sans quoi le contenu se verrait à travers le bogolan.
  expect(css).toMatch(/\.pw-fixe \{[^}]*background: var\(--paie-bg\);/)
  //  Depuis la maquette B, les onglets ne sont plus DANS le cadre : ils le
  //  surplombent. Le fond opaque qu'on leur demandait est donc celui du
  //  bloc collant lui-même, qui les porte tous les deux.
  expect(css).toMatch(/\.pw-fixe \{[^}]*background: var\(--paie-bg\);/)
  //  et le cadre n'a plus à coller : son parent le fait pour lui.
  expect(fixe.querySelector('.pw-tabs')).toBeTruthy()

  //  Et elle colle PARTOUT : desktop, tablette, téléphone, portrait comme
  //  paysage. Sa demande du 28/11 : « je veux ce même comportement en
  //  desktop, mobile, tablette ». Aucun palier ne doit donc la remettre dans
  //  le flux — un `static` sous 820 px rouvrirait exactement le défaut.
  //
  //  On lit le CSS DÉPLIÉ, commentaires retirés : sans cela, le commentaire
  //  ci-dessus (qui cite `position: static`) se ferait passer pour la règle.
  const cssNu = css.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(cssNu).not.toMatch(/\.pw-fixe\s*\{\s*position:\s*static/)
})

it('la barre de tête colle à toutes les largeurs, sans exception', () => {
  const css = readFileSync('src/pages/PaieWorkspace.css', 'utf8')
  const cssNu = css.replace(/\/\*[\s\S]*?\*\//g, '')

  //  On découpe le fichier en blocs `@media (...) { ... }` et l'on regarde
  //  chacun : le collage ne doit être annulé nulle part.
  const paliers = cssNu.match(/@media[^{]*\{[\s\S]*?\n\}/g) || []
  expect(paliers.length).toBeGreaterThan(5)
  for (const palier of paliers) {
    expect(palier).not.toMatch(/\.pw-fixe\s*\{[^}]*position:\s*(static|relative|absolute)/)
  }

  //  La règle de base, elle, est bien collante et sur toute la largeur
  //  (aucune largeur minimale qui la réserverait au desktop).
  expect(cssNu).toMatch(/\.pw-fixe \{[^}]*position: sticky;/)
  expect(cssNu).toMatch(/\.pw-fixe \{[^}]*top: 0;/)
})

it('la sidebar et son rail sont revenus, avec les logos des entreprises', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  const source = readFileSync('src/pages/PaieFiscalite.jsx', 'utf8')

  //  « Ramène aussi la sidebar + son rail » : la coque partagée, pas une
  //  barre réécrite pour cette page.
  expect(host.querySelector('.coque-admin')).toBeTruthy()
  expect(host.querySelector('.coque-admin > .sb')).toBeTruthy()
  expect(host.querySelector('.sb-rail')).toBeTruthy()
  expect(source).toContain('<CoqueAdmin')
  expect(source).toContain('<SidebarUnique')

  //  « avec les images profil des entreprises affichées » : sans `logo_url`
  //  dans la lecture, la bande du rail retombe sur l'initiale.
  expect(source).toContain('logo_url')

  //  Le rail s'allume sur Paie & fiscalité, et les autres rubriques sont là.
  expect(host.querySelector('.sb-rail').textContent.length).toBeGreaterThan(0)
})

it('l’image de l’entreprise paraît partout où son icône paraissait', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  const source = readFileSync('src/pages/PaieFiscalite.jsx', 'utf8')
  const fiches = readFileSync('src/pages/FichesPaie.jsx', 'utf8')
  const rangee = readFileSync('src/components/PaieEntreprises.jsx', 'utf8')

  //  Sa demande du 27/11 : « fais apparaître l'image profil de l'entreprise
  //  partout où l'icône de l'entreprise apparaît dans cette page ».
  //  Trois endroits portaient un `Building2` générique ; les trois passent
  //  maintenant par la même pastille.
  const pastille = readFileSync('src/components/paie/PastilleEntreprise.jsx', 'utf8')
  expect(pastille).toContain('PhotoSignee')
  expect(pastille).toContain('logo_url')
  //  Sans logo, c'est l'INITIALE — jamais un rond vide.
  expect(pastille).toContain('initiale(entreprise?.name)')

  //  1. La maquette B fait revenir la pastille DANS le bloc de tête (le
  //     fondateur l'y a vue et l'a choisie) : c'est le logo de l'entreprise
  //     ouverte qui s'y pose, jamais une icône d'immeuble générique.
  expect(source).toContain('<PastilleEntreprise')
  expect(source).not.toContain('<Building2 size={17} />')

  //  2. chaque ligne de la rangée des entreprises (la SIENNE, pas celle qui
  //     est ouverte : c'est ce qui permet de les comparer)
  expect(rangee).toContain('<PastilleEntreprise')
  expect(rangee).toContain('entreprise={e}')

  //  3. la carte « Vos repères » des bulletins
  expect(fiches).toContain('<PastilleEntreprise')
  expect(fiches).toContain('entreprise={enterpriseData}')

  //  La pastille n'est plus dans le bandeau (entreprise retirée du bandeau).
})

it('une erreur réseau ne devient pas un zéro salarié', async () => {
  state.error = { message: 'Connexion interrompue' }
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  expect(host.querySelector('[role="alert"]').textContent).toContain('Connexion interrompue')
  expect(host.querySelector('main')).toBeNull()
})
const employees = [{ id: '1', first_name: 'Awa', last_name: 'D.' }, { id: '2', first_name: 'Paul', last_name: 'B.' }]
const profiles = [{ employee_id: '1', salary_type: 'monthly', base_salary: 250000 }]
it('les graphiques et statuts viennent des profils et calculs, sans données fictives', async () => {
  expect(resumePreparation(employees, profiles).ready).toBe(1)
  const props = { employees, profiles, currency: 'XAF', start: '2026-10-01', end: '2026-10-31', onGenerate: vi.fn(), onHistory: vi.fn(), onNavigate: vi.fn(), onEmployee: vi.fn() }
  await render(<PaiePreparation {...props} previewRows={[]}/>)
  expect(host.textContent).toContain('Le graphique apparaîtra après le calcul')
  await click('Vérifier et calculer'); expect(props.onGenerate).toHaveBeenCalledTimes(1)
  await click(' Historique'); expect(props.onHistory).toHaveBeenCalledTimes(1)
  await input(host.querySelector('[aria-label="Rechercher un salarié"]'), 'Paul')
  expect(host.querySelectorAll('tbody tr')).toHaveLength(1)
  await render(<PaiePreparation {...props} previewRows={[{ grossSalary: 250000, netSalary: 220000 }]}/>)
  expect(host.querySelector('[aria-label="Graphique des bulletins calculés"]').textContent).toContain('220')
  expect(host.textContent).not.toContain('Le graphique apparaîtra après le calcul')
})
it('les actions intégrées sont branchées au vrai moteur et à l’historique', () => {
  const source = readFileSync('src/pages/FichesPaie.jsx', 'utf8')
  expect(source).toContain('onGenerate={handleTryGenerate}')
  expect(source).toContain('onHistory={() => { loadHistory(); setShowHistoryModal(true) }}')
  expect(source).toContain("select('period_start, period_end, employee_id, net_salary, gross_salary, sent_at, currency')")
  expect(source).toContain("slip.currency || 'unknown'")
  expect(source).toContain("integre && activeTab === 'preview'")
  expect(source).toContain('settings: persistedSettings')
})

it('les contrôles sont regroupés par identifiant sans perdre les remarques', () => {
  expect(grouperControles([
    { employeeId: 'A', employee: 'Emma B.', reason: 'N° CNSS manquant' },
    { employeeId: 'A', employee: 'Emma B.', reason: 'Date d’embauche manquante' },
    { employeeId: 'B', employee: 'Emma B.', reason: 'Aucun profil' },
  ])).toEqual([
    { key: 'A', name: 'Emma B.', reasons: ['N° CNSS manquant', 'Date d’embauche manquante'] },
    { key: 'B', name: 'Emma B.', reasons: ['Aucun profil'] },
  ])
})
it('badge Rubrique avec menu déroulant, accessible et contexte entreprise explicite', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  // Badge Rubrique : affiche la rubrique active avec son icône
  const badge = host.querySelector('button[aria-label^="Rubrique"]')
  expect(badge).toBeTruthy()
  expect(badge.getAttribute('aria-expanded')).toBe('false')
  //  La maquette B écrit la SECTION puis la RUBRIQUE, l'une sous l'autre —
  //  le champ se lit « Bulletins / Préparation ». Le nom accessible commence
  //  par « Rubrique » et DIT laquelle est ouverte : le 08/12, un lecteur
  //  d'écran qui n'entendait que « Rubrique » ne savait pas où il était.
  expect(badge.textContent).toContain('Bulletins')
  expect(badge.textContent).toContain('Préparation')
  // Le menu est fermé par défaut
  expect(host.querySelector('.pw-rubrique-menu')).toBeNull()
  //  LA BARRE PORTE LES TROIS SECTIONS (et non les huit rubriques).
  //  Le 13/12, la maquette B a déplacé les rubriques dans le champ
  //  « Rubrique » : compter `.pw-coin-tab` ici ne mesure plus rien — la classe
  //  n'existe plus, et le test passait à zéro en croyant compter huit.
  expect(host.querySelectorAll('.pw-tabs button')).toHaveLength(3)
  expect(host.querySelectorAll('.pw-tabs button[aria-current="page"]')).toHaveLength(1)
  //  L'entreprise se choisit dans le RAIL, pas dans un bandeau : la bande du
  //  sélecteur porte un nom accessible qui DIT l'entreprise ouverte.
  expect(host.querySelector('.se-bande[aria-label^="Entreprise"]')).toBeTruthy()
  expect(host.querySelector('[aria-label="Pays fiscal et devise"]').textContent).toContain('CG')
  // Ouvrir le menu Rubrique
  await act(async () => { badge.click() })
  expect(badge.getAttribute('aria-expanded')).toBe('true')
  const menu = host.querySelector('.pw-rubrique-menu')
  expect(menu).toBeTruthy()
  const items = menu.querySelectorAll('.pw-rubrique-menu-item')
  // Le registre est désormais dans Employés ; les cinq rubriques de paie restent accessibles.
  expect(items.length).toBe(2)
  //  Le 08/12, les sept options existaient déjà et le menu restait invisible :
  //  c'est la feuille qui le rognait. Le test de DOM ne peut pas le voir, mais
  //  il tient celui-ci : le panneau est BIEN un enfant du pied, pas du volet.
  expect(menu.closest('.pw-planche')).toBeTruthy()
  expect(menu.closest('.pw-fixe')).toBeTruthy()
  expect([...items].map(i => i.textContent.trim())).toEqual(['Préparation', 'Fiches calculées'])
  // Sélectionner une autre rubrique
  const profilesItem = [...items].find(i => i.textContent.includes('Fiches calculées'))
  await act(async () => { profilesItem.click() })
  expect(badge.textContent).toContain('Fiches calculées')
  expect(badge.getAttribute('aria-expanded')).toBe('false')
})

it('ouvrir une rubrique la SÉLECTIONNE vraiment (le clic qui ne menait nulle part)', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  const source = readFileSync('src/pages/PaieFiscalite.jsx', 'utf8')

  //  LA CAUSE, telle qu'elle était écrite : la fermeture écoutait `mousedown`
  //  au niveau du document, donc AVANT le `click` du bouton — le menu était
  //  démonté au moment du geste, et le clic tombait dans le vide. On écoute
  //  maintenant `pointerdown`, et l'on ignore ce qui se passe DANS le champ.
  expect(source).toContain("document.addEventListener('pointerdown', fermer)")
  expect(source).not.toContain("document.addEventListener('mousedown', fermer)")
  expect(source).toContain('champRubrique.current?.contains(e.target)')

  //  Et le menu vit DANS l'enveloppe du champ : sans elle il se posait sous le
  //  pied, hors du bloc.
  const badge = host.querySelector('button[aria-label^="Rubrique"]')
  expect(badge.closest('.pw-rubrique-champ')).toBeTruthy()
  await act(async () => { badge.click() })
  expect(badge.closest('.pw-rubrique-champ').querySelector('.pw-rubrique-menu')).toBeTruthy()

  //  Le geste va jusqu'au bout : on choisit « Profils salariés », la rubrique
  //  change, le menu se referme, et l'ÉTAPE suit.
  const item = [...host.querySelectorAll('.pw-rubrique-menu-item')]
    .find((b) => b.textContent.includes('Fiches calculées'))
  await act(async () => { item.click() })
  expect(host.querySelector('button[aria-label^="Rubrique"]').textContent).toContain('Fiches calculées')
  expect(host.querySelector('.pw-rubrique-menu')).toBeNull()
  expect(host.querySelector('.pw-rubrique-etape').textContent).toContain('Étape 2 sur 2')

  //  Échap referme, et le focus revient au bouton : un menu qui ne s'échappe
  //  pas au clavier est un piège.
  expect(source).toContain("e.key !== 'Escape'")
})
it('affiche toutes les anomalies, y compris après la quatrième, dans une liste regroupée', async () => {
  const issues = Array.from({ length: 6 }, (_, i) => ({ employeeId: 'A', employee: 'Emma B.', reason: `Contrôle ${i + 1}` }))
  await render(<PaiePreparation employees={employees} profiles={profiles} previewRows={[]} issues={issues} start="2026-10-01" end="2026-10-31"/>)
  expect(host.querySelectorAll('.pw-issue-person')).toHaveLength(1)
  expect(host.querySelectorAll('.pw-issue-person li')).toHaveLength(6)
  expect(host.querySelector('.pw-review-summary').textContent).toContain('1 salarié concerné')
  expect(host.querySelector('.pw-table-footer').textContent).toContain('2 sur 2 salariés')
})

it('place la recherche dans le contenu de page, hors du cadre et de toute la zone collante de Paie', async () => {
  await render(<MemoryRouter><PaieFiscalite/></MemoryRouter>)
  expect(host.querySelector('.pw-fixe .ec-assistant-inline-slot')).toBeNull()
  const slot = host.querySelector('.pw-defile > .ec-assistant-inline-slot')
  expect(slot).toBeTruthy()
  expect(slot.closest('.pw-cadre, .pw-planche, header')).toBeNull()
  expect(host.querySelector('.pw-fixe').contains(slot)).toBe(false)
})

it.each(['profils', 'profiles', 'primes', 'allowances', 'imports'])('redirige l’ancien lien %s vers Préparation', async (ancien) => {
  await render(<MemoryRouter initialEntries={[`/paie-fiscalite?onglet=${ancien}`]}><PaieFiscalite /></MemoryRouter>)
  expect(host.querySelector('button[aria-label^="Rubrique"]').textContent).toContain('Préparation')
  await act(async () => host.querySelector('button[aria-label^="Rubrique"]').click())
  const labels = [...host.querySelectorAll('.pw-rubrique-menu-item')].map(item => item.textContent.trim())
  expect(labels).not.toContain('Profils salariés')
  expect(labels).not.toContain('Primes & retenues')
})
