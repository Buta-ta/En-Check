import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const page = readFileSync(new URL('../../pages/Admins.jsx', import.meta.url), 'utf8')

describe('confidentialité de la liste des administrateurs', () => {
  it('ne sélectionne jamais password_hash pour afficher les profils', () => {
    const fields = page.match(/const ADMIN_LIST_FIELDS = `([\s\S]*?)`/)?.[1]

    expect(fields).toBeTruthy()
    expect(fields).not.toMatch(/password_hash/i)
    expect(fields).not.toContain('*')
    expect(page).toMatch(/\.from\('admins'\)\s*\.select\(ADMIN_LIST_FIELDS\)/)
  })

  it('ne récupère que l’identifiant après la création d’un administrateur', () => {
    expect(page).toMatch(
      /\.from\('admins'\)\s*\.insert\(\{[\s\S]*?\}\)\s*\.select\('id'\)\s*\.single\(\)/,
    )
  })
})
