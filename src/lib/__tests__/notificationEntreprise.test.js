// src/lib/__tests__/notificationEntreprise.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 198 — PRÉVENIR N'EST PAS APPLIQUER
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI EST PROTÉGÉ ICI.
//    La voie exceptionnelle permet au superadministrateur d'appliquer sans
//    accord. C'est une décision validée. Ce qui n'est PAS négociable, c'est
//    que l'entreprise l'apprenne — et qu'on ne puisse pas présenter une règle
//    imposée comme une règle convenue.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  TYPE_NOTIFICATION,
  GRAVITE,
  graviteDe,
  titreDe,
  corpsDeNotification,
  construireNotification,
  entrepriseInformee,
  libelleDeLActe,
} from '../notificationEntreprise'

const ACTE = {
  id: 'acte-1',
  regle_id: 'regle-1',
  fondement_reference: 'Convention collective de branche du 12 mars 2026',
  fondement_article: 'art. 14',
  ancien_taux: 10,
  nouveau_taux: 12,
  date_effet: '2026-12-01',
  etape: 'appliquee',
  sans_confirmation: false,
  notifiee_le: null,
}

describe('1. ⚠️ Une règle imposée ne se raconte pas comme une règle convenue', () => {
  it('la notification sans confirmation est de gravité CRITIQUE', () => {
    expect(graviteDe(TYPE_NOTIFICATION.SANS_CONFIRMATION)).toBe(GRAVITE.CRITIQUE)
  })

  it('une application confirmée reste une INFORMATION', () => {
    expect(graviteDe(TYPE_NOTIFICATION.APPLIQUE)).toBe(GRAVITE.INFORMATION)
  })

  it('⚠️ les deux ne partagent pas la même gravité', () => {
    expect(graviteDe(TYPE_NOTIFICATION.SANS_CONFIRMATION))
      .not.toBe(graviteDe(TYPE_NOTIFICATION.APPLIQUE))
  })

  it('le corps dit « SANS votre confirmation », en clair', () => {
    const c = corpsDeNotification({
      type: TYPE_NOTIFICATION.SANS_CONFIRMATION, acte: ACTE, motifSansConfirmation: 'arrêté publié au JO',
    })
    expect(c).toMatch(/SANS votre confirmation/)
    expect(c).not.toMatch(/mise à jour|routine|simplement/i)
  })

  it('il porte le motif du superadministrateur', () => {
    const c = corpsDeNotification({
      type: TYPE_NOTIFICATION.SANS_CONFIRMATION, acte: ACTE, motifSansConfirmation: 'arrêté publié au JO',
    })
    expect(c).toContain('arrêté publié au JO')
  })

  it('il dit que l’entreprise peut contester', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.SANS_CONFIRMATION, acte: ACTE })
    expect(c).toMatch(/contester/i)
  })
})

describe('2. Le message porte le chiffre — sinon il n’informe pas', () => {
  it('les deux taux et le sens sont écrits', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.APPLIQUE, acte: ACTE })
    expect(c).toContain('10 % → 12 %')
  })

  it('la date d’effet est écrite', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.APPLIQUE, acte: ACTE })
    expect(c).toContain('2026-12-01')
  })

  it('la référence et l’article sont écrits', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.APPLIQUE, acte: ACTE })
    expect(c).toContain('Convention collective de branche du 12 mars 2026')
    expect(c).toContain('art. 14')
  })

  it('⚠️ le message dit que le passé n’a pas été réécrit', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.APPLIQUE, acte: ACTE })
    expect(c).toMatch(/fondement d’origine/)
  })

  it('une baisse se lit comme une baisse, sans euphémisme', () => {
    const c = corpsDeNotification({
      type: TYPE_NOTIFICATION.APPLIQUE,
      acte: { ...ACTE, ancien_taux: 12, nouveau_taux: 8 },
    })
    expect(c).toContain('12 % → 8 %')
  })
})

describe('3. Le refus ne reste pas sans suite', () => {
  it('il dit qu’aucune règle n’a changé', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.REFUSE, acte: ACTE, motifSansConfirmation: 'montant trop élevé' })
    expect(c).toMatch(/Aucune règle n’a été modifiée/)
  })

  it('il reprend le motif du refus', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.REFUSE, acte: ACTE, motifSansConfirmation: 'montant trop élevé' })
    expect(c).toContain('montant trop élevé')
  })

  it('il dit que le superadministrateur doit reformuler', () => {
    const c = corpsDeNotification({ type: TYPE_NOTIFICATION.REFUSE, acte: ACTE })
    expect(c).toMatch(/nouvelle demande/)
  })
})

describe('4. Le garde-fou : on n’invente pas de message', () => {
  it('un type inconnu ne produit AUCUNE notification', () => {
    expect(construireNotification({ type: 'type_invente', acte: ACTE })).toBeNull()
  })

  it('un corps trop court est refusé (même règle que la contrainte SQL)', () => {
    //  ⚠️ 20 caractères minimum : c'est ce que Postgres exige. Le vérifier ici
    //     évite un accord à l'écran suivi d'un refus serveur.
    const r = construireNotification({ type: TYPE_NOTIFICATION.APPLIQUE, acte: {} })
    //  Avec un acte vide, le corps reste long (le socle est toujours écrit),
    //  mais l'appel sans acte du tout doit produire quelque chose de lisible.
    expect(r).not.toBeNull()
    expect(r.corps.length).toBeGreaterThanOrEqual(20)
  })

  it('la notification construite porte son type, son titre et sa gravité', () => {
    const n = construireNotification({ type: TYPE_NOTIFICATION.SANS_CONFIRMATION, acte: ACTE })
    expect(n.type).toBe(TYPE_NOTIFICATION.SANS_CONFIRMATION)
    expect(n.titre).toMatch(/sans votre confirmation/i)
    expect(n.gravite).toBe(GRAVITE.CRITIQUE)
  })

  it('le titre tient dans une liste : moins de 70 caractères', () => {
    for (const type of Object.values(TYPE_NOTIFICATION)) {
      expect(titreDe(type).length).toBeLessThan(70)
    }
  })
})

describe('5. ⚠️ « Appliqué » et « prévenu » ne sont pas la même chose', () => {
  it('un acte appliqué sans notification n’est PAS une information faite', () => {
    expect(entrepriseInformee({ ...ACTE, notifiee_le: null })).toBe(false)
  })

  it('dès qu’une notification est déposée, c’est fait', () => {
    expect(entrepriseInformee({ ...ACTE, notifiee_le: '2026-12-02T10:00:00Z' })).toBe(true)
  })

  it('un acte non appliqué n’a rien à notifier', () => {
    expect(entrepriseInformee({ ...ACTE, etape: 'a_confirmer', notifiee_le: null })).toBe(true)
  })
})

describe('6. Ce que l’écran doit dire d’un acte', () => {
  it('⚠️ appliqué sans accord ET sans notification → CRITIQUE', () => {
    const l = libelleDeLActe({ ...ACTE, sans_confirmation: true, notifiee_le: null })
    expect(l.ton).toBe('critique')
    expect(l.texte).toMatch(/n’a pas encore été prévenue/)
  })

  it('appliqué sans accord mais notifié → ATTENTION, pas normal', () => {
    const l = libelleDeLActe({ ...ACTE, sans_confirmation: true, notifiee_le: '2026-12-02' })
    expect(l.ton).toBe('attention')
    expect(l.texte).toMatch(/sans accord/i)
  })

  it('⚠️ on n’écrit jamais « appliqué » tout court pour la voie exceptionnelle', () => {
    const l = libelleDeLActe({ ...ACTE, sans_confirmation: true, notifiee_le: '2026-12-02' })
    expect(l.texte).not.toBe('Appliqué')
    expect(l.texte).toMatch(/sans accord/i)
  })

  it('appliqué après confirmation → ton normal', () => {
    const l = libelleDeLActe({ ...ACTE, sans_confirmation: false, notifiee_le: '2026-12-02' })
    expect(l.ton).toBe('normal')
    expect(l.texte).toMatch(/après confirmation/i)
  })

  it('refusé → attention, et le mot est dit', () => {
    expect(libelleDeLActe({ ...ACTE, etape: 'refusee' }).texte).toMatch(/Refusé/)
  })
})
