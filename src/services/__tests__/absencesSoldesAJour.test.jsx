// ═══════════════════════════════════════════════════════════
// 🌴 UN SOLDE BOUGE QUAND UN CONGÉ BOUGE
//
// Constat du 09/12/2026 : aucun trigger ne recalcule un solde. Les trois
// triggers des absences, des demandes et des soldes n'émettent que des
// notifications (vérifié en base). Le solde d'un employé ne bougeait donc
// qu'au clic sur « Recalculer tous les soldes », et la carte affichait
// entre-temps un chiffre périmé que rien ne signalait.
//
// Ces verrous tiennent le contrat, pas l'implémentation : les cinq gestes
// qui déplacent un solde passent par UN SEUL chemin de rafraîchissement.
// ═══════════════════════════════════════════════════════════

import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const PAGE = readFileSync('src/pages/Absences.jsx', 'utf8')

// Un corps de fonction, de sa signature à l'accolade qui la referme.
function corps(signature) {
  const i = PAGE.indexOf(signature)
  if (i === -1) throw new Error(`fonction absente : ${signature}`)
  let n = 0
  for (let j = PAGE.indexOf('{', i); j < PAGE.length; j += 1) {
    if (PAGE[j] === '{') n += 1
    if (PAGE[j] === '}') { n -= 1; if (n === 0) return PAGE.slice(i, j + 1) }
  }
  throw new Error(`fonction non refermée : ${signature}`)
}

it('1. un seul chemin rafraîchit les soldes, et il recalcule puis relit', () => {
  const f = corps('const rafraichirSoldes = useCallback(')
  expect(f).toContain('recalculateForEmployee')
  expect(f).toContain('loadLeaveBalancesPreview')
  // un échec de recalcul ne doit pas perdre le geste déjà enregistré
  expect(f).toContain('catch')
})

it('2. approuver une demande de congé recalcule le solde de l’employé', () => {
  const f = corps('const handleReviewRequest = async')
  expect(f).toContain("if (reviewAction === 'approuve')")
  expect(f).toContain('rafraichirSoldes([selectedRequest.employee_id])')
})

it('3. enregistrer une absence de congé approuvée recalcule le solde', () => {
  const f = corps('const handleSave = async')
  expect(f).toContain("record.reason === 'conge'")
  expect(f).toContain("record.status === 'approuve'")
  expect(f).toContain('rafraichirSoldes([record.employee_id])')
})

it('4. les gestes qui déplacent un solde appellent tous le même chemin', () => {
  // approbation, enregistrement, changement de statut, suppression d'une absence,
  // suppression d'une demande : cinq entrées, un seul calcul.
  const appels = PAGE.match(/rafraichirSoldes\(\[[^\]]*\]\)/g) || []
  expect(appels.length).toBeGreaterThanOrEqual(5)
})

it('5. approuver OU refuser un congé déplace le solde dans les deux sens', () => {
  const f = corps('const handleStatusChange = async')
  expect(f).toContain("absence?.reason === 'conge'")
  expect(f).toContain('rafraichirSoldes([absence.employee_id])')
})

it('6. supprimer une absence ou une demande rend les jours au solde', () => {
  expect(corps('const handleDelete = async')).toContain('rafraichirSoldes')
  expect(corps('const handleDeleteRequest = async')).toContain('rafraichirSoldes')
})

it('7. la page ne calcule plus aucun solde à partir du plafond', () => {
  // défaut du 09/12 : « plafond − pris » présenté comme un reste
  expect(PAGE).not.toContain('plafond - (joursPrisParEmploye')
  expect(PAGE).not.toMatch(/restant:\s*Math\.max\(0,\s*plafond - pris\)/)
})
