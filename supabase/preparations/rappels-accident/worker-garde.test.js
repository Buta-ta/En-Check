import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('garde du worker candidat', () => {
  it('reste fermée et interrompt avant toute réclamation de rappels', () => {
    const source = readFileSync('supabase/preparations/rappels-accident/worker-candidat.ts', 'utf8')
    expect(source).toContain('const AUTORISATION_DIFFEREE_VALIDEE: boolean = false')
    const garde = source.indexOf("if (!AUTORISATION_DIFFEREE_VALIDEE) return Response.json")
    const reclamation = source.indexOf("client.rpc('prototype_rappel_reclamer'")
    const reconciliation = source.indexOf("client.rpc('prototype_rappel_reconcilier'")
    expect(garde).toBeGreaterThan(-1)
    expect(garde).toBeLessThan(reclamation)
    expect(garde).toBeLessThan(reconciliation)
  })
})
