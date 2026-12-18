import { expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase',()=>({supabase:{},supabaseEmployee:{},default:{}}))
import { calculerSortieAutoClose } from '../hoursCalculator'
import { setActiveTimezone, resetActiveTimezone } from '../../utils/timezoneUtils'

it('calcule la fin prévue dans le fuseau de l’entreprise, pas celui du navigateur',()=>{
  setActiveTimezone('UTC')
  try {
    const sortie = calculerSortieAutoClose('2025-01-05T20:30:00Z',{
      fuseau:'Asia/Tokyo',plan:{start_time:'05:00',end_time:'10:00'},referenceNow:'2025-01-07T00:00:00Z',
    })
    expect(sortie.toISOString()).toBe('2025-01-06T01:00:00.000Z')
    expect(sortie.autoCloseNiveau).toBe(1)
  } finally { resetActiveTimezone() }
})
