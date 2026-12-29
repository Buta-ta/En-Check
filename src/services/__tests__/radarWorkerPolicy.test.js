import { describe, expect, it } from 'vitest'
import { classerLivraison, comparerSecret } from '../../../supabase/functions/radar-notifications/policy.js'

describe('politique de livraison du worker Radar', () => {
  it('compare le secret sans accepter les valeurs de longueur différente', () => {
    expect(comparerSecret('secret-1','secret-1')).toBe(true)
    expect(comparerSecret('secret-1','secret-2')).toBe(false)
    expect(comparerSecret('secret','secret-long')).toBe(false)
  })

  it('ne relance pas un résultat incertain après acceptation partielle', () => {
    expect(classerLivraison({httpStatus:200,acceptes:1,echecs:1})).toEqual({outcome:'uncertain',error:'partial_acceptance'})
    expect(classerLivraison({httpStatus:502,acceptes:0,echecs:0})).toEqual({outcome:'uncertain',error:'http_502'})
    expect(classerLivraison({httpStatus:200,acceptes:1,echecs:0})).toEqual({outcome:'accepted',error:null})
    expect(classerLivraison({httpStatus:200,acceptes:0,echecs:0})).toEqual({outcome:'failed',error:'http_200'})
    expect(classerLivraison({httpStatus:400})).toEqual({outcome:'failed',error:'http_400'})
  })
})
