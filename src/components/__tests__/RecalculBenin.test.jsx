import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 180 — L'ÉCRAN DE RECALCUL NE PEUT PAS RÉÉCRIRE LA PAIE PAR ACCIDENT
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ MÊME MÉTHODE QUE `branchementEcrans.test.jsx` : on lit la source. Le
//     dépôt ne rend pas de composants (pas de @testing-library), et un rendu
//     simulé ne prouverait pas ce qui compte ici — l'ORDRE des gestes.

const lire = (c) => readFileSync(new URL(`../../${c}`, import.meta.url), 'utf8')
const src = lire('components/RecalculBenin.jsx')

describe('1. le calcul et l’écriture sont deux gestes distincts', () => {
  it('⚠️ « Calculer les écarts » ne fait qu’appeler `preparer`', () => {
    const bloc = src.slice(src.indexOf('const lancer'), src.indexOf('const classement'))
    expect(bloc).toContain('await preparer()')
    //  ⚠️ Le calcul ne doit contenir AUCUN appel d'écriture.
    expect(bloc).not.toContain('appliquer(')
    expect(bloc).not.toContain('rectifier')
  })

  it('⚠️ l’écriture est dans une fonction séparée, jamais automatique', () => {
    expect(src).toContain('const ecrire = useCallback')
    //  Aucun useEffect ne déclenche l'écriture : elle suit un clic.
    const effets = src.match(/useEffect\(/g) || []
    expect(effets).toHaveLength(0)
  })
})

describe('2. ⚠️ l’écriture exige un MOT TAPÉ', () => {
  it('un mot de confirmation explicite est exigé', () => {
    expect(src).toContain("const MOT_DE_CONFIRMATION = 'RECALCULER'")
    expect(src).toContain('confirmation.trim().toUpperCase() !== MOT_DE_CONFIRMATION')
  })

  it('le bouton d’écriture est désactivé tant que le mot n’est pas bon', () => {
    expect(src).toContain('disabled={!pretAEcrire}')
  })

  it('⚠️ pas une case à cocher — une case se coche par réflexe', () => {
    expect(src).not.toMatch(/<input[^>]*type="checkbox"/)
    expect(src).toMatch(/<input[\s\S]{0,200}spellCheck="false"/)
  })

  it('l’écran explique POURQUOI cette saisie existe', () => {
    expect(src).toContain('un clic au mauvais endroit ne réécrive pas la paie')
  })
})

describe('3. ⚠️ les baisses sont montrées avant d’être écrites', () => {
  it('le classement passe par la même fonction que le moteur', () => {
    //  ⚠️ Un second tri afficherait un ordre différent de celui qui décide
    //     des écritures — et l'humain validerait autre chose que ce qu'il lit.
    expect(src).toContain('classerLot')
    expect(src).toContain("from '../services/recalculPays'")
  })

  it('le bloc des baisses dit que le salarié a déjà reçu l’argent', () => {
    expect(src).toContain('déjà reçu l’argent')
  })

  it('le nombre de baisses est rappelé au moment de décider', () => {
    expect(src).toMatch(/classement\.baisses\.length\} en baisse/)
  })
})

describe('4. ⚠️ les échecs ne sont jamais repliés', () => {
  it('le bloc des échecs est au premier niveau, hors de tout <details>', () => {
    const iEchecs = src.indexOf('recalc-bloc--echec')
    expect(iEchecs).toBeGreaterThan(-1)
    //  ⚠️ On retire les commentaires AVANT de compter : le fichier parle de
    //     `<details>` dans une explication, et ce mot n'est pas une balise.
    //     Le test échouait sur sa propre documentation (expected 2 to be 1).
    const sansCommentaires = src.slice(0, iEchecs)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    const ouvertes = (sansCommentaires.match(/<details/g) || []).length
    const fermees = (sansCommentaires.match(/<\/details>/g) || []).length
    //  ⚠️ Un <details> laissé ouvert engloutirait le bloc des échecs : il
    //     faudrait cliquer pour apprendre que le lot n'est pas complet.
    expect(ouvertes).toBe(fermees)
  })

  it('il dit que ces bulletins ne seront PAS rectifiés', () => {
    expect(src).toContain('ne seront pas rectifiés')
  })
})

describe('5. ce que l’écran promet et ne promet pas', () => {
  it('il écrit que le calcul ne modifie rien', () => {
    expect(src).toContain('Ce bouton ne modifie rien')
  })

  it('il dit que les originaux restent consultables', () => {
    expect(src).toContain('restent consultables')
  })

  it('⚠️ il ne prétend pas envoyer les rectifications aux salariés', () => {
    expect(src).toContain('brouillon')
    expect(src).not.toMatch(/envoyée?s? aux salariés/i)
  })

  it('le montant net est SIGNÉ et expliqué', () => {
    expect(src).toContain('positif = à verser')
    expect(src).toContain('trop-perçu')
  })
})

describe('6. toute variable CSS utilisée est définie', () => {
  it('aucune variable de charte fantôme', () => {
    const css = lire('components/RecalculBenin.css')
    const utilisees = [...new Set(css.match(/--charte-[a-z0-9-]+/g) || [])]
    const tokens = lire('styles/tokens.css') + lire('styles/charte.css')
    const fantomes = utilisees.filter((v) => !new RegExp(`${v}\\s*:`).test(tokens))
    expect(fantomes).toEqual([])
  })

  it('le CSS ne code aucune couleur en dur', () => {
    const css = lire('components/RecalculBenin.css')
    expect(css).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/)
    expect(css).not.toMatch(/rgb\(|rgba\(/)
  })
})

describe('7. ⚠️ un écart venu des DONNÉES n’est pas écrit', () => {
  it('les non-rectifiables sont comptés et écartés de l’écriture', () => {
    expect(src).toContain('nonRectifiables')
    expect(src).toContain('NE seront PAS rectifiés')
    //  L'écriture reçoit `ecrivables`, jamais `aRectifier` en entier.
    expect(src).toContain('await appliquer(ecrivables)')
    expect(src).not.toContain('await appliquer(classement.aRectifier)')
  })

  it('il dit pourquoi : un pointage manquant n’est pas un trop-perçu', () => {
    expect(src).toContain('régulariserait un pointage manquant')
  })

  it('le bloc des non-rectifiables est hors de tout <details>', () => {
    const i = src.indexOf('NE seront PAS rectifiés')
    const avant = src.slice(0, i)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    expect((avant.match(/<details/g) || []).length).toBe((avant.match(/<\/details>/g) || []).length)
  })
})
