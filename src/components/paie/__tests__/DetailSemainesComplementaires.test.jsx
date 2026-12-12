import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import DetailSemainesComplementaires from '../DetailSemainesComplementaires'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 194 — LE DÉTAIL DES SEMAINES DOIT ÊTRE RELISABLE SUR L'ÉCRAN
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE FICHIER DÉFEND UNE PROPRIÉTÉ PRÉCISE : l'encart ne CONTREDIT JAMAIS
//    le bulletin. Il ne recalcule rien ; il déplie ce qui est déjà là.
//    Le jour où il recalculerait, il pourrait afficher 9 200 pendant que le
//    bulletin porte 9 000 — et c'est le salarié qui aurait à trancher.
// ═══════════════════════════════════════════════════════════════════════════

const BULLETIN = {
  heures: 8,
  montant: 9200,
  tranches: [
    { taux: 1100, heures: 4, montant: 4400, semaines: ['2026-03-02', '2026-03-09'], article: 'Art. 5', reference: 'Convention 2026', date_effet: '2026-01-01' },
    { taux: 1200, heures: 4, montant: 4800, semaines: ['2026-03-16', '2026-03-23'], article: 'Art. 5', reference: 'Avenant mars', date_effet: '2026-03-16' },
  ],
}

const texte = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('1. Les deux tranches sont dépliées', () => {
  const t = texte(renderToStaticMarkup(h(DetailSemainesComplementaires, { heuresComplementaires: BULLETIN })))

  it('chaque tranche montre heures × taux = montant', () => {
    expect(t).toContain('4 h')
    expect(t).toContain('1 100 F')
    expect(t).toContain('4 400 F')
    expect(t).toContain('1 200 F')
    expect(t).toContain('4 800 F')
  })

  it('⚠️ l’article est cité : un taux sans article est un chiffre sans origine', () => {
    expect(t).toContain('Art. 5')
  })

  it('la date d’effet est lisible', () => {
    expect(t).toContain('16/03/2026')
  })

  it('les semaines concernées sont nommées', () => {
    expect(t).toContain('02/03/2026')
    expect(t).toContain('23/03/2026')
  })
})

describe('2. 🔴 Le total affiché est celui du bulletin', () => {
  it('9 200 F, comme la ligne de gain — jamais une somme recalculée', () => {
    const t = texte(renderToStaticMarkup(h(DetailSemainesComplementaires, { heuresComplementaires: BULLETIN })))
    expect(t).toContain('9 200 F')
  })

  it('⚠️ un total qui DIVERGE de la somme des tranches ne devient pas le mauvais total', () => {
    //  Cas volontairement incohérent : les tranches font 9 200, le bulletin
    //  dit 9 100. L'encart doit afficher 9 100 — c'est le bulletin qui fait
    //  foi. Recalculer ici ferait de l'écran une seconde source de vérité.
    const t = texte(renderToStaticMarkup(h(DetailSemainesComplementaires, {
      heuresComplementaires: { ...BULLETIN, montant: 9100 },
    })))
    expect(t).toContain('9 100 F')
    expect(t).not.toContain('9 200 F')
  })
})

describe('3. Une seule tranche : pas de total redondant', () => {
  const t = texte(renderToStaticMarkup(h(DetailSemainesComplementaires, {
    heuresComplementaires: { montant: 4400, tranches: [BULLETIN.tranches[0]] },
  })))
  it('le détail reste, le total n’est pas répété', () => {
    expect(t).toContain('4 400 F')
    expect(t).not.toContain('Total')
  })
})

describe('4. 🔴 Les heures refusées sont dites, pas effacées', () => {
  const t = texte(renderToStaticMarkup(h(DetailSemainesComplementaires, {
    heuresComplementaires: {
      ...BULLETIN,
      heures_non_versees: 3,
      semaines_non_versees: [
        { lundi: '2026-03-30', date: '2026-03-30', heures: 3, raison: 'aucun_taux', motif: 'Aucun taux conventionnel connu à cette date.' },
      ],
    },
  })))

  it('les heures dues et non payées sont annoncées', () => {
    expect(t).toContain('3 h non versées')
  })

  it('le motif est cité', () => {
    expect(t).toContain('Aucun taux conventionnel connu')
  })

  it('⚠️ et le refus n’empêche pas de voir ce qui EST payé', () => {
    expect(t).toContain('4 400 F')
  })
})

describe('5. Rien à dire : rien à l’écran', () => {
  it('aucune donnée → aucun cadre', () => {
    expect(renderToStaticMarkup(h(DetailSemainesComplementaires, { heuresComplementaires: null }))).toBe('')
  })
  it('un bulletin sans heures complémentaires ne montre pas un cadre vide', () => {
    expect(renderToStaticMarkup(h(DetailSemainesComplementaires, {
      heuresComplementaires: { heures: 0, montant: 0, tranches: [] },
    }))).toBe('')
  })
})
