// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase',()=>({supabase:{},supabaseEmployee:{},default:{}}))
import { PointagesPassportGrid, PointagesLivePulseRibbon } from '../PointagesAfroTechSections'

it('présente un repos prévu, et non une absence ou un planning indisponible',async()=>{
  const node=document.createElement('div');document.body.append(node);const root=createRoot(node)
  const p={ employee:{id:'emp',first_name:'Ada',last_name:'Test'},status:'repos',totalSecondes:0,
    pauses:[],attendances:[],scheduleInfo:{mode:'none',label:'Repos prévu',hasBreak:false},payslipEntries:[] }
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  try {
    await act(async()=>root.render(<><PointagesPassportGrid pointages={[p]} selectedDate="2025-01-06" onSelectPointage={()=>{}} /><PointagesLivePulseRibbon pointages={[p]} selectedDate="2025-01-06" /></>))
    expect(node.textContent).toContain('Repos prévu')
    expect(node.textContent).not.toContain('Planning non disponible dans En-Check')
    const pulse=node.querySelector('.pointages-live-pulse')
    expect(pulse.textContent).toContain('Repos prévu')
  } finally { await act(async()=>root.unmount());node.remove() }
})
