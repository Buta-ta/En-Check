import { describe, it, expect } from 'vitest'
import { proposerSortie, formaterHeureMinutes, minutesDepuisHeure, SEUILS_SORTIE } from '../estimationSortie'
import { rappelDu, choisirDestinataires, composerRappel, initiales, DELAI_RAPPEL_MINUTES } from '../rappelSortie'

const h = (hh, mm = 0) => hh * 60 + mm

describe('proposerSortie', () => {
  it('abstient sans planning ni historique', () => {
    expect(proposerSortie({}).kind).toBe('abstention')
  })

  it('planning seul : plage étroite, confiance faible', () => {
    const r = proposerSortie({ heurePrevueMinutes: h(17) })
    expect(r.kind).toBe('proposition')
    expect(r.confiance).toBe('faible')
    expect(r.plage.fin - r.plage.debut).toBe(SEUILS_SORTIE.largeurMinMinutes)
  })

  it('historique cohérent et planning concordant : confiance haute', () => {
    const r = proposerSortie({ heurePrevueMinutes: h(17), sortiesHistorique: [h(17, 5), h(17, 10), h(17, 12), h(17, 8), h(17, 15)] })
    expect(r.kind).toBe('proposition')
    expect(r.confiance).toBe('haute')
    expect(r.repères).toBe(5)
    expect(r.plage.debut).toBeLessThanOrEqual(r.heure)
    expect(r.plage.fin).toBeGreaterThanOrEqual(r.heure)
  })

  it('planning et habitude divergents : confiance faible, signalé', () => {
    const r = proposerSortie({ heurePrevueMinutes: h(17), sortiesHistorique: [h(18), h(18, 5), h(18, 2)] })
    expect(r.confiance).toBe('faible')
    expect(r.raisons.join(' ')).toMatch(/divergent/)
  })

  it('dispersion trop forte : abstention', () => {
    const r = proposerSortie({ heurePrevueMinutes: h(17), sortiesHistorique: [h(15), h(17), h(19), h(21)] })
    expect(r.kind).toBe('abstention')
  })

  it('historique insuffisant sans planning : abstention', () => {
    expect(proposerSortie({ sortiesHistorique: [h(17), h(17, 5)] }).kind).toBe('abstention')
  })

  it('ignore les valeurs non numériques', () => {
    const r = proposerSortie({ sortiesHistorique: [h(17), null, NaN, h(17, 4), h(17, 8)] })
    expect(r.repères).toBe(3)
  })
})

describe('formatage des heures', () => {
  it('écrit les heures au format français', () => {
    expect(formaterHeureMinutes(h(17, 5))).toBe('17 h 05')
    expect(formaterHeureMinutes(h(17))).toBe('17 h 00')
    expect(minutesDepuisHeure('17:20')).toBe(h(17, 20))
    expect(minutesDepuisHeure('25:00')).toBeNull()
  })
})

describe('rappelDu', () => {
  const proposition = { kind: 'proposition', plage: { debut: h(17, 10), fin: h(17, 35) } }

  it('pas de rappel avant la fin de plage + délai', () => {
    expect(rappelDu({ proposition, maintenantMinutes: h(17, 35) + DELAI_RAPPEL_MINUTES - 1 })).toBe(false)
    expect(rappelDu({ proposition, maintenantMinutes: h(17, 35) + DELAI_RAPPEL_MINUTES })).toBe(true)
  })

  it('pas de rappel si la sortie existe, si déjà envoyé, ou si abstention', () => {
    const t = h(18)
    expect(rappelDu({ proposition, sortieReelle: true, maintenantMinutes: t })).toBe(false)
    expect(rappelDu({ proposition, dejaEnvoye: true, maintenantMinutes: t })).toBe(false)
    expect(rappelDu({ proposition: { kind: 'abstention' }, maintenantMinutes: t })).toBe(false)
  })
})

describe('destinataires', () => {
  it('ne garde que les administrateurs', () => {
    const admins = [{ id: 1, role: 'admin' }, { id: 2, role: 'super_admin' }, { id: 3, role: 'lead' }, { id: 4 }]
    expect(choisirDestinataires(admins).map(a => a.id)).toEqual([1, 2])
  })
})

describe('composerRappel', () => {
  const proposition = { kind: 'proposition', plage: { debut: h(17, 10), fin: h(17, 35) } }

  it('repli sur les initiales sans photo', () => {
    const r = composerRappel({ prenom: 'Aïcha', nom: 'Kone', proposition })
    expect(r.push.avatar).toEqual({ type: 'initiales', texte: 'AK' })
    expect(r.push.corps).toContain('Aïcha K.')
    expect(r.push.corps).toContain('17 h 10 à 17 h 35')
  })

  it('accepte une photo https seulement', () => {
    expect(composerRappel({ prenom: 'A', nom: 'B', photoUrl: 'https://cdn.exemple/p.jpg', proposition }).push.avatar.type).toBe('photo')
    expect(composerRappel({ prenom: 'A', nom: 'B', photoUrl: 'http://x/p.jpg', proposition }).push.avatar.type).toBe('initiales')
  })

  it('échappe le HTML de l’e-mail', () => {
    const r = composerRappel({ prenom: '<img src=x onerror=alert(1)>', nom: 'B', proposition })
    expect(r.email.html).not.toContain('<img')
    expect(r.email.html).toContain('&lt;img')
  })

  it('initiales : repli si nom absent', () => {
    expect(initiales('', '')).toBe('?')
  })
})
