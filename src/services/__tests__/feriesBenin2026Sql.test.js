import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { it, expect } from 'vitest'
import { feriesDuModele, modeleFeries } from '../modelesFeries'

const sql = readFileSync(new URL('../../../supabase/migrations/20261219130000_feries_benin_lunaires_2026.sql', import.meta.url), 'utf8')

it('ajoute trois fêtes nationales non récurrentes, sans doublon ni modification des autres lignes', async () => {
  const db = new PGlite()
  try {
    await db.exec(`CREATE TABLE public.public_holidays (
      enterprise_id uuid, country_code text, name text, date date,
      is_recurring boolean DEFAULT true, is_worked boolean DEFAULT false,
      overtime_rate integer DEFAULT 100
    );`)
    const initiales = feriesDuModele(modeleFeries('BJ'), 2026).filter(f => f.nature !== 'lunaire')
    for (const f of initiales) {
      await db.query('INSERT INTO public.public_holidays (country_code,name,date,is_recurring) VALUES ($1,$2,$3,$4)', ['BJ', f.nom, f.date, f.recurrent])
    }
    await db.exec(`INSERT INTO public.public_holidays VALUES
      (NULL, 'FR', 'Témoin étranger', '2026-03-20', false, true, 25),
      ('00000000-0000-0000-0000-000000000001', 'BJ', 'Témoin entreprise', '2026-05-27', false, true, 50);`)
    await db.exec(sql)
    await db.exec(sql)
    const { rows } = await db.query("SELECT name, date::text, is_recurring, is_worked FROM public.public_holidays WHERE country_code = 'BJ' AND enterprise_id IS NULL ORDER BY date")
    expect(rows).toHaveLength(14)
    expect(rows.map(r => [r.name, r.date, r.is_recurring])).toEqual(
      feriesDuModele(modeleFeries('BJ'), 2026).map(f => [f.nom, f.date, f.recurrent]),
    )
    expect(rows.every(r => r.is_worked === false)).toBe(true)
    const temoins = await db.query("SELECT name, is_worked, overtime_rate FROM public.public_holidays WHERE name LIKE 'Témoin%' ORDER BY name")
    expect(temoins.rows).toEqual([
      { name: 'Témoin entreprise', is_worked: true, overtime_rate: 50 },
      { name: 'Témoin étranger', is_worked: true, overtime_rate: 25 },
    ])
    // Le code historique BEN ne doit pas être dupliqué en BJ lors d'un rejeu.
    await db.exec("UPDATE public.public_holidays SET country_code = 'BEN' WHERE name = 'Korité';")
    await db.exec(sql)
    expect((await db.query("SELECT count(*)::int AS n FROM public.public_holidays WHERE name = 'Korité'")).rows[0].n).toBe(1)
  } finally {
    await db.close()
  }
}, 30000)
