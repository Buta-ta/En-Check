import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { tauxDefautConges } from '../leaveBalanceService'

const PAGE = readFileSync('src/pages/Absences.jsx', 'utf8')

function blocEntre(debut, fin) {
  const i = PAGE.indexOf(debut)
  expect(i, `début introuvable : ${debut}`).toBeGreaterThanOrEqual(0)
  const j = PAGE.indexOf(fin, i + debut.length)
  expect(j, `fin introuvable : ${fin}`).toBeGreaterThan(i)
  return PAGE.slice(i, j)
}

describe('Absences — entreprise active, pays et réponses asynchrones', () => {
  it('le rail est le seul choix d’entreprise de la page', () => {
    const rail = blocEntre('<SidebarUnique', '/>')
    expect(PAGE).toContain("useEntrepriseActiveOptionnel()")
    expect(PAGE).toContain("useState(() => entrepriseActiveIdContexte || 'all')")
    expect(rail).toContain('entrepriseActive={entrepriseActivePourRail}')
    expect(rail).toContain('surEntreprise={changerEntrepriseDepuisRail}')
    expect(PAGE).not.toContain('className="abs-outils-entreprise"')
    expect(PAGE).not.toContain('setSelectedEntrepriseId(e.target.value)')
  })

  it('synchronise l’entreprise et le pays, avec le taux légal par défaut', () => {
    const changement = blocEntre('const changerEntrepriseDepuisRail', '/*  L\'écran d\'attente')
    expect(changement).toContain('setSelectedEntrepriseId(id)')
    expect(changement).toContain('setPaysEntreprise(pays)')
    expect(changement).toContain('leave_days_per_month: tauxDefautConges(pays)')
    expect(changement).toContain('setAbsences([])')
    expect(changement).toContain('setLeaveRequests([])')
    expect(changement).toContain('demandeDonneesAbsences.current += 1')
    expect(changement).toContain('demandeDemandesConges.current += 1')
    expect(changement).toContain('demandeConfigConges.current += 1')
    expect(changement).toContain('demandeSoldesConges.current += 1')

    expect(tauxDefautConges('BJ')).toBe(2)
    expect(tauxDefautConges('ZZ')).toBe(1.75)
  })

  it('ne laisse pas les lectures de l’ancienne entreprise remplacer les nouvelles', () => {
    const chargements = [
      ['const loadData = useCallback', 'const loadLeaveRequests = useCallback'],
      ['const loadLeaveRequests = useCallback', 'const loadLeaveConfig = useCallback'],
      ['const loadLeaveConfig = useCallback', 'const loadLeaveBalancesPreview = useCallback'],
      ['const loadLeaveBalancesPreview = useCallback', 'useEffect(() => {\n    if (!admin || !accessChecked) return'],
    ]

    for (const [debut, fin] of chargements) {
      const bloc = blocEntre(debut, fin)
      expect(bloc).toContain('const demande = ++')
      expect(bloc).toContain('demande !==')
    }
  })

  it('n’invente pas de comparaison juridique pour la vue consolidée', () => {
    const modale = blocEntre('function ModaleConformiteConges', 'function FelicitationConges')
    const appel = blocEntre('<ModaleConformiteConges', '/>')
    expect(appel).toContain("selectedEntrepriseId === 'all'")
    expect(appel).toContain('vueConsolidee=')
    expect(modale).toContain('Pas de comparaison propre à un pays')
    expect(modale).toContain('Les sources légales ne sont pas fusionnées entre plusieurs pays.')
    expect(modale).toContain('Choisissez une entreprise dans le rail')
  })
})
