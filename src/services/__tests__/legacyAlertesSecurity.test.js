import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../../../supabase/migrations/20261228000011_legacy_alertes_service_role_only.sql', import.meta.url), 'utf8')
const hook = readFileSync(new URL('../../hooks/useNotifications.js', import.meta.url), 'utf8')

describe('ancienne production d’alertes limitée au backend', () => {
  it('révoque les RPC SECURITY DEFINER de production aux rôles client et garde le runner service-only', () => {
    expect(migration).toContain('revoke all on function %s from public, anon, authenticated')
    expect(migration).toContain('grant execute on function %s to service_role')
    expect(migration).toContain('encheck_signaux_controler_toutes_entreprises() to service_role')
    expect(migration).toContain('active:=false')
  })

  it('ne déclenche plus de scan de production depuis le hook navigateur', () => {
    expect(hook).not.toContain("rpc('encheck_alertes_scan'")
    expect(hook).not.toContain("rpc('encheck_signaux_controler'")
    expect(hook).not.toContain('/functions/v1/send-push')
  })
})
