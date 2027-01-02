import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
const sql = readFileSync('supabase/preparations/rappels-accident/planification-candidate.sql', 'utf8')
describe('ordonnanceur candidat', () => {
  it('est hors migration, bloqué, et désactivé même si installé pour test', () => {
    expect(sql).toContain("RAISE EXCEPTION 'Planification rappel interdite")
    expect(sql).toContain("cron.schedule('encheck-rappel-accident'")
    expect(sql).toContain('active:=false')
    expect(sql).toContain('length(v_secret)<32')
    expect(sql).not.toContain('service_role_key')
  })
})
