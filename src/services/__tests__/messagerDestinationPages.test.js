import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'
import { expect, it, vi } from 'vitest'

// Execute the actual page callbacks, not a second implementation of their wiring.
function callback(page) {
 const code = readFileSync(`src/pages/${page}.jsx`, 'utf8')
 const ast = parse(code, { sourceType: 'module', plugins: ['jsx'] })
 let trouve
 function walk(n) {
  if (!n || typeof n !== 'object') return
  if (n.type === 'ObjectProperty' && n.key.name === 'onConsulter') trouve = n.value
  if (n.type === 'JSXAttribute' && ['onConsulter', 'onConsulterSignal'].includes(n.name.name)) trouve = n.value.expression
  for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') walk(v)
 }
 walk(ast)
 expect(trouve).toBeTruthy()
 return context => vm.runInNewContext(`(${code.slice(trouve.start, trouve.end)})`, context)
}
it.each([
 ['Absences', 'setActiveTab', 'demandes', 'setRequestFilter', 'en_attente', '.abs-demandes'],
 ['Planning', 'setPlanningView', 'demandes', 'setRequestFilter', 'pending', '.sk-requests-view'],
])('%s ouvre le vrai onglet des demandes et le filtre en attente', (page, setter, tab, filtre, statut, region) => {
 const context = { [setter]: vi.fn(), [filtre]: vi.fn(), rejoindreListeMessager: vi.fn() }
 callback(page)(context)({path:'/'+page.toLowerCase()})
 expect(context[setter]).toHaveBeenCalledWith(tab)
 expect(context[filtre]).toHaveBeenCalledWith(statut)
 expect(context.rejoindreListeMessager).toHaveBeenCalledWith(region)
})
it('Retards applique la date connue sans relancer un chargement identique', () => {
 const context = { setSearch:vi.fn(), selectedDate:'2026-10-14', viewMode:'semaine', changeContext:vi.fn(f=>f()),setSelectedDate:vi.fn(),setViewMode:vi.fn(),rejoindreListeMessager:vi.fn() }
 callback('Retards')(context)({date:'2026-10-15'})
 expect(context.setSelectedDate).toHaveBeenCalledWith('2026-10-15')
 expect(context.setViewMode).toHaveBeenCalledWith('jour')
 context.changeContext.mockClear();context.selectedDate='2026-10-15';context.viewMode='jour'
 callback('Retards')(context)({date:'2026-10-15'})
 expect(context.changeContext).not.toHaveBeenCalled()
 expect(context.rejoindreListeMessager).toHaveBeenCalledWith('.rt-main')
})
it('Pointages ouvre la liste, retire les filtres masquants, préserve entreprise et date connue', () => {
 const params=new URLSearchParams('entreprise=e1&q=ancien&status=absent&date=2026-10-14')
 const context={navigate:vi.fn(),URLSearchParams,state:{showAlertsPanel:false},dispatch:vi.fn(),setSearchParams:vi.fn(f=>f(params)),rejoindreListeMessager:vi.fn()}
 callback('Pointages')(context)({path:'/pointages',date:'2026-10-15'})
 const next=context.setSearchParams.mock.results[0].value
 expect(next.get('entreprise')).toBe('e1');expect(next.get('date')).toBe('2026-10-15');expect(next.has('q')).toBe(false);expect(next.has('status')).toBe(false)
 expect(context.dispatch).toHaveBeenCalledWith({type:'TOGGLE_ALERTS_PANEL'})
 callback('Pointages')(context)({path:'/heures-supplementaires'})
 expect(context.navigate).toHaveBeenCalledWith('/heures-supplementaires')
})
it('Heures supplémentaires suit la destination réellement fournie par la cloche', () => {
 const context={navigate:vi.fn(),setSelectedDate:vi.fn(),setViewMode:vi.fn(),rejoindreListeMessager:vi.fn()}
 callback('HeuresSupplementaires')(context)({path:'/pointages'})
 expect(context.navigate).toHaveBeenCalledWith('/pointages')
 callback('HeuresSupplementaires')(context)({path:'/heures-supplementaires',date:null})
 expect(context.rejoindreListeMessager).toHaveBeenCalledWith('.ot-list, .ot-main')
 expect(context.setSelectedDate).not.toHaveBeenCalled()
})
