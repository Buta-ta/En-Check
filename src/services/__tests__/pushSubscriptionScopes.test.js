import { describe, expect, it } from 'vitest'
import { pushSubscriptionScopes } from '../../../supabase/functions/_shared/push-subscription-scopes.js'

describe('périmètre des abonnements push', () => {
  it('une campagne entreprise ne consulte que les abonnements rattachés à cette entreprise', () => {
    expect(pushSubscriptionScopes('ent-a', null)).toEqual([
      { enterpriseId: 'ent-a', userIds: [], allEnterprises: false },
    ])
  })

  it('un envoi explicitement individuel peut inclure uniquement les comptes désignés', () => {
    expect(pushSubscriptionScopes('ent-a', ['user-a', 'user-a'])).toEqual([
      { enterpriseId: null, userIds: ['user-a'], allEnterprises: true },
    ])
  })

  it('une liste vide ou invalide ne provoque jamais une diffusion', () => {
    expect(pushSubscriptionScopes('ent-a', [])).toEqual([])
    expect(pushSubscriptionScopes('ent-a', [''])).toEqual([])
    expect(pushSubscriptionScopes('ent-a', 'invalid')).toEqual([])
    expect(pushSubscriptionScopes(null, [])).toEqual([])
  })

  it('une diffusion globale est le seul scope sans entreprise qui sélectionne tous les abonnements', () => {
    expect(pushSubscriptionScopes(null, null)).toEqual([
      { enterpriseId: null, userIds: [], allEnterprises: true },
    ])
  })

  it('une diffusion individuelle globale reste limitée aux identifiants explicitement désignés', () => {
    expect(pushSubscriptionScopes(null, ['user-a', 'user-b'])).toEqual([
      { enterpriseId: null, userIds: ['user-a', 'user-b'], allEnterprises: true },
    ])
  })
})
