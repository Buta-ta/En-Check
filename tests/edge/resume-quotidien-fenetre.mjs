import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('fenêtre locale sans trou, y compris bascule heure été/hiver', async () => {
  const db = new PGlite()
  try {
    await db.exec('create role anon; create role authenticated; create role service_role;')
    await db.exec(await readFile('supabase/migrations/20261207213755_resume_quotidien_fenetre.sql', 'utf8'))
    const { rows } = await db.query(`select extract(epoch from fin-debut)/3600 as heures from public.encheck_resume_quotidien_fenetre('2026-03-29','Europe/Paris')`)
    assert.equal(Number(rows[0].heures), 23)
    const hiver = await db.query(`select extract(epoch from fin-debut)/3600 as heures from public.encheck_resume_quotidien_fenetre('2026-10-25','Europe/Paris')`)
    assert.equal(Number(hiver.rows[0].heures), 25)
    await assert.rejects(db.query(`select * from public.encheck_resume_quotidien_fenetre('2026-03-29','pas-un-fuseau')`))
  } finally { await db.close() }
})
