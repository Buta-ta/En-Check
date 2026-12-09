// La fiche d'un collaborateur (/employes/:id) doit afficher la scène validée
// de l'annuaire, branchée sur ses VRAIES requêtes. Ces contrôles lisent la
// source : ils vérifient que chaque requête est bien déclarée dans un groupe,
// sinon la jauge monterait sans raison.
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

const page = readFileSync('src/pages/Employee360.jsx', 'utf8')
const cssFiche = readFileSync('src/pages/Employee360.css', 'utf8')
const ecran = readFileSync('src/components/EmployesLoadingScreen.jsx', 'utf8')

const nomsSuivis = [...page.matchAll(/suivre\(\s*'([a-zA-Z]+)'/g)].map((m) => m[1])
const blocGroupes = page.slice(
  page.indexOf('export const ETAPES_CHARGEMENT_FICHE'),
  page.indexOf('const NOMBRE_REQUETES_FICHE'),
)
const nomsGroupes = [...blocGroupes.matchAll(/requetes: \[([^\]]+)\]/g)]
  .flatMap((m) => m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean))

describe('Fiche employé — cohérence des données des cartes', () => {
  it('charge les absences qui chevauchent la période, même si elles ont commencé avant', () => {
    const debutRequete = page.indexOf(".from('absences')")
    const finRequete = page.indexOf(".from('encheck_pauses')", debutRequete)
    const requete = page.slice(debutRequete, finRequete)
    expect(requete).toContain(".lte('start_date', dateDuJour)")
    expect(requete).toContain('.or(`end_date.is.null,end_date.gte.${anneeDebut}`)')
    expect(requete).not.toContain(".gte('start_date', anneeDebut)")
    expect(requete).not.toContain(".lte('end_date', dateDuJour)")
  })
})

describe('Fiche employé — écran de chargement sur la progression réelle', () => {
  it('garde les colonnes à leur hauteur propre sans réduire les cartes en largeur', () => {
    const grille = cssFiche.slice(cssFiche.indexOf('.e360-grille {'), cssFiche.indexOf('.e360-col {'))
    const colonne = cssFiche.match(/\.e360-col \{([^}]+)\}/)?.[1] || ''
    expect(grille).toContain('display: grid')
    expect(grille).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))')
    expect(grille).toContain('align-items: start')
    expect(colonne).toContain('align-self: start')
    expect(colonne).toContain('width: 100%')
    expect(colonne).toContain('flex-direction: column')
    // La colonne remplit sa piste et garde le stretch interne des cartes.
    expect(colonne).not.toContain('align-items: flex-start')
    expect(cssFiche).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(cssFiche).toContain('minmax(330px, 1.3fr)')
    expect(cssFiche).toContain('container: e360-activity / inline-size')
    expect(cssFiche).toContain('@container e360-activity (max-width: 420px)')
  })

  it('remplace le point pulsant par la scène de l’annuaire', () => {
    expect(page).toContain('<EmployesLoadingScreen')
    expect(page).toContain('etapes={ETAPES_CHARGEMENT_FICHE}')
    expect(page).toContain('progression={progressionChargement}')
    expect(page).toContain('dataReady={!chargement}')
    // L'ancien indicateur doit avoir disparu du JSX comme du CSS.
    expect(page).not.toContain('Lecture de la fiche…')
    expect(page).not.toContain('e360-charge')
    const css = readFileSync('src/pages/Employee360.css', 'utf8')
    expect(css).not.toContain('.e360-charge')
  })

  it('suit les 13 requêtes réelles, chacune dans un seul groupe', () => {
    expect(nomsSuivis).toHaveLength(13)
    expect(new Set(nomsSuivis).size).toBe(13)
    expect([...nomsGroupes].sort()).toEqual([...nomsSuivis].sort())
  })

  it('ne force la scène qu’à la première ouverture', () => {
    expect(page).toContain('dureeMin={dejaVueRef.current ? 0 : EMPLOYES_INTRO_MS}')
    expect(page).toContain('const [plancherFait, setPlancherFait] = useState(')
    // Sous jsdom (les 102 tests d'intégration), aucun plancher : la page se rend tout de suite.
    expect(page).toContain('/jsdom/i.test(navigator.userAgent')
  })

  it('garde la jauge silencieuse si un autre appel de fiche a démarré', () => {
    expect(page).toContain('if (numeroDuTour !== tourRef.current) return resultat')
    expect(page).toContain('tourRef.current += 1')
    expect(page).toContain('requetesRef.current.clear()')
  })

  it('expose les textes réglables de l’écran, sans dupliquer le composant', () => {
    for (const prop of ['etapes = ETAPES_CHARGEMENT_EMPLOYES', 'marque', 'titrePret', 'statutPret', 'legende', 'dureeMin = EMPLOYES_INTRO_MS']) {
      expect(ecran).toContain(prop)
    }
    // Le minuteur se règle une seule fois au montage : une mise à jour de
    // progression ne doit pas le remettre à zéro.
    expect(ecran).toContain('}, [])')
    expect(ecran).toContain('const dureeRef = useRef(dureeMin)')
  })

  it('reste en français, sans anglicisme d’interface', () => {
    const textes = [...page.matchAll(/(?:court|detail|titrePret|statutPret|legende|marque)=[{'"` ]*([^'"`\n}]+)/g)].map((m) => m[1])
    expect(textes.join(' ')).not.toMatch(/\b(Loading|Loading…|Chargement de la fiche de|Employee|Dashboard)\b/i)
    expect(page).toContain('Chargement de la fiche')
  })
})
