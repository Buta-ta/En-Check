// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { EntrepriseActiveProvider } from '../../contexts/EntrepriseActiveContext'
import Geopointage from '../../pages/Geopointage'

const { faux } = vi.hoisted(() => {
  const f = { tables: {}, journal: [], attente: null, signOut: vi.fn(async () => ({ error: null })) }
  f.from = (table) => {
    const e = { table, filtres: {}, single: false, action: 'select', payload: null }
    const q = {
      select: (_cols, options) => { e.head = Boolean(options?.head); return q },
      eq: (k, v) => { e.filtres[k] = v; return q },
      order: () => q, gte: () => q, lte: () => q, not: () => q,
      single: () => { e.single = true; return q },
      maybeSingle: () => { e.single = true; return q },
      update: (payload) => { e.action = 'update'; e.payload = payload; return q },
      insert: (payload) => { e.action = 'insert'; e.payload = payload; return q },
      delete: () => { e.action = 'delete'; return q },
      then: (resolve, reject) => {
        const attente = e.table === 'geofences' && e.filtres.enterprise_id === 'a' ? f.attente : null
        return Promise.resolve(attente).then(() => {
          f.journal.push({ ...e, filtres: { ...e.filtres } })
          let lignes = (f.tables[table] || []).filter(row => Object.entries(e.filtres).every(([k, v]) => row[k] === v))
          if (e.action === 'insert') f.tables[table].push({ id: 'z-new', ...e.payload })
          if (e.action === 'update') lignes.forEach(row => Object.assign(row, e.payload))
          if (e.action === 'delete') f.tables[table] = f.tables[table].filter(row => !lignes.includes(row))
          return { data: e.single ? lignes[0] || null : lignes.map(x => ({ ...x })), error: null, count: e.head ? lignes.length : null }
        }).then(resolve, reject)
      },
    }
    return q
  }
  return { faux: f }
})

vi.mock('../../lib/supabase', () => ({ supabase: {
  from: (...args) => faux.from(...args),
  auth: { signOut: (...args) => faux.signOut(...args) },
  storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://example.test/logo-signe.png' }, error: null }) }) },
  channel: () => ({ on() { return this }, subscribe() { return this } }),
  removeChannel: vi.fn(),
} }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: vi.fn() }) }))
vi.mock('leaflet.markercluster', () => ({}))
vi.mock('leaflet', () => {
  const objet = () => ({ setView() { return this }, addTo() { return this }, on() { return this }, bindPopup() { return this }, addLayer() { return this }, clearLayers() {}, remove() {}, invalidateSize() {}, getZoom() { return 15 }, getBounds() { return { isValid: () => false } } })
  return { default: { Icon: { Default: { prototype: {}, mergeOptions() {} } }, map: objet, tileLayer: objet, markerClusterGroup: objet, circle: objet, marker: objet, divIcon: () => ({}), featureGroup: objet } }
})

let host, root
const superAdmin = { id: 'adm', role: 'super_admin', first_name: 'Awa' }
const admin = { id: 'adm', role: 'admin', enterprise_id: 'a', selectedEnterprise: { id: 'a', name: 'Entreprise A' } }
const pause = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) }) }
const click = async (node) => { expect(node).toBeTruthy(); await act(async () => node.dispatchEvent(new MouseEvent('click', { bubbles: true }))); await pause() }
async function ouvrir(utilisateur) {
  localStorage.setItem('admin', JSON.stringify(utilisateur))
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/geopointage']}>
      <EntrepriseActiveProvider><Geopointage /></EntrepriseActiveProvider>
    </MemoryRouter>,
  ))
  await pause(); await pause()
}

async function choisirEntreprise(id) {
  if (id === 'all') {
    await click(host.querySelector('.se-bande'))
    await click(document.querySelector('.se-ligne--toutes'))
    return
  }
  const entreprise = faux.tables.enterprises.find((ent) => ent.id === id)
  expect(entreprise, `entreprise de test introuvable : ${id}`).toBeTruthy()
  await click(host.querySelector('.se-bande'))
  await click([...document.querySelectorAll('button.se-ligne')]
    .find((ligne) => ligne.textContent.includes(entreprise.name)))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear(); faux.journal.length = 0; faux.attente = null; faux.signOut.mockClear()
  faux.tables = {
    enterprises: [
      { id: 'a', name: 'Entreprise A', is_active: true, logo_url: 'https://example.test/logo-a.png', module_geolocalisation: true },
      { id: 'b', name: 'Entreprise B', is_active: true, logo_url: 'https://example.test/storage/v1/object/authenticated/photos/geob.png', module_carte_temps_reel: true },
    ],
    geofences: [
      { id: 'za', enterprise_id: 'a', name: 'Zone A', is_active: true, radius_meters: 100 },
      { id: 'zb', enterprise_id: 'b', name: 'Zone B', is_active: true, radius_meters: 200 },
    ],
    employees: [], attendances: [],
  }
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks() })

describe('Géopointage : coque et périmètre', () => {
  it('présente une zone et ses gestes sans mélanger les mesures et les états', async () => {
    Object.assign(faux.tables.geofences[0], { name: 'Togbin', latitude: 6.34905, longitude: 2.31384, radius_meters: 200, is_blocking: false })
    await ouvrir(admin)
    const section = host.querySelector('.ct-zones')
    expect(section.querySelector('.ct-zones-introduction h2').textContent).toContain('Les zones du site')
    expect(section.querySelector('.ct-zones-note').textContent).toContain('1 zone · 1 active')
    const ligne = section.querySelector('.ct-zone')
    expect(ligne.querySelector('.ct-zone-numero').textContent).toBe('01')
    expect(ligne.querySelector('.ct-zone-nom').textContent).toBe('Togbin')
    expect(ligne.querySelector('.ct-zone-meta').textContent).toContain('6.34905, 2.31384 · rayon 200 m')
    expect(ligne.querySelector('.ct-zone-etats').textContent).toContain('Non bloquante')
    expect(ligne.querySelector('.ct-zone-etats').textContent).toContain('Active')
    for (const nom of ['Modifier la zone Togbin', 'Éteindre la zone Togbin', 'Supprimer la zone Togbin']) {
      expect([...ligne.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === nom)).toBeTruthy()
    }
    await click(ligne.querySelector('[aria-label="Éteindre la zone Togbin"]'))
    expect(section.querySelector('.ct-zone-etats').textContent).toContain('Éteinte')
    expect(section.querySelector('[aria-label="Rallumer la zone Togbin"]')).toBeTruthy()
  })
  it('conserve l’état vide et le verrou de création pour toutes les entreprises', async () => {
    await ouvrir(superAdmin)
    const section = host.querySelector('.ct-zones')
    expect(section.textContent).toContain('Choisissez une entreprise')
    expect([...section.querySelectorAll('button')].find(b => b.textContent.includes('Tracer une zone')).disabled).toBe(true)
    faux.tables.geofences = []
    await choisirEntreprise('a')
    expect(section.textContent).toContain('Aucune zone tracée pour cette entreprise')
    expect([...section.querySelectorAll('button')].find(b => b.textContent.includes('Tracer une zone')).disabled).toBe(false)
  })
  it('synchronise le rail et le sélecteur et affiche les logos', async () => {
    await ouvrir(superAdmin)
    expect(host.querySelector('.coque-admin > .sb > .sb-rail')).toBeTruthy()
    expect(host.querySelector('.ec-cultural-bottom')).toBeNull()
    expect(host.querySelector('.ct-bascule')).toBeNull()
    await click(host.querySelector('.se-bande'))
    expect(document.querySelector('.se-liste img[src="https://example.test/logo-a.png"]')).toBeTruthy()
    expect(document.querySelector('.se-liste img[src="https://example.test/logo-signe.png"]')).toBeTruthy()
    await click([...document.querySelectorAll('button.se-ligne')].find(el => el.textContent.includes('Entreprise A')))
    expect(host.querySelector('.se-bande').textContent).toContain('Entreprise A')
    expect(host.querySelector('.ct-seuil-nom').textContent).toBe('Entreprise A')
    expect(host.textContent).toContain('Zone A'); expect(host.textContent).not.toContain('Zone B')
    await choisirEntreprise('b')
    expect(host.querySelector('.se-bande').textContent).toContain('Entreprise B')
    expect(host.textContent).toContain('Zone B'); expect(host.textContent).not.toContain('Zone A')
  })
  it('empêche les réponses tardives de réafficher les zones de l’entreprise quittée', async () => {
    await ouvrir(superAdmin)
    let resolve
    faux.attente = new Promise(r => { resolve = r })
    await choisirEntreprise('a')
    await choisirEntreprise('b')
    expect(host.textContent).toContain('Zone B')
    await act(async () => { resolve(); await faux.attente }); await pause()
    expect(host.textContent).toContain('Zone B'); expect(host.textContent).not.toContain('Zone A')
  })
  it('protège le formulaire de zone au changement de périmètre', async () => {
    await ouvrir(superAdmin)
    await choisirEntreprise('a')
    await click([...host.querySelectorAll('button')].find(b => b.textContent.includes('Tracer une zone')))
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    await choisirEntreprise('b')
    expect(host.querySelector('.se-bande').textContent).toContain('Entreprise A')
    await choisirEntreprise('b')
    expect(host.querySelector('.se-bande').textContent).toContain('Entreprise B')
    expect(faux.journal.filter(e => e.action === 'insert')).toHaveLength(0)
  })
  it('filtre les pointages et ouvre la fiche de l’employé', async () => {
    const heure = new Date().toISOString()
    faux.tables.attendances.push(
      { id: 'p-a', enterprise_id: 'a', employee_id: 'e1', employees: { id: 'e1', first_name: 'Awa', last_name: 'Koffi', matricule: 'E01' }, location_lat: 6.3, location_lng: 2.4, is_within_zone: true, check_type: 'in', check_time: heure },
      { id: 'p-b', enterprise_id: 'a', employee_id: 'e2', employees: { id: 'e2', first_name: 'Sika', last_name: 'Bio', matricule: 'E02' }, location_lat: 6.4, location_lng: 2.5, is_within_zone: false, check_type: 'out', check_time: heure },
    )
    await ouvrir(admin)
    expect(host.querySelectorAll('.ct-planche')).toHaveLength(2)
    await click([...host.querySelectorAll('.ct-cle')].find(b => b.textContent.includes('Hors zone')))
    expect(host.querySelectorAll('.ct-planche')).toHaveLength(1)
    expect(host.querySelector('.ct-planche').textContent).toContain('Sika')
    await click(host.querySelector('.ct-planche'))
    expect(host.querySelector('[role="dialog"]').textContent).toContain('Sika Bio')
    await click(host.querySelector('[aria-label="Fermer la fiche"]'))
    await click([...host.querySelectorAll('.ct-cle')].find(b => b.textContent.trim() === 'Tous'))
    const recherche = host.querySelector('input[aria-label="Chercher un employé dans la liste"]')
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(recherche, 'E01'); recherche.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(host.querySelectorAll('.ct-planche')).toHaveLength(1)
    expect(host.querySelector('.ct-planche').textContent).toContain('Awa')
  })
  it('crée, modifie et désactive une zone sans changer son entreprise', async () => {
    await ouvrir(superAdmin)
    await choisirEntreprise('a')
    await click([...host.querySelectorAll('button')].find(b => b.textContent.includes('Tracer une zone')))
    const fields = host.querySelectorAll('.ct-formulaire input[type="text"], .ct-formulaire input[type="number"]')
    for (const [index, value] of ['Site test', '6.3', '2.4'].entries()) {
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(fields[index], value); fields[index].dispatchEvent(new Event('input', { bubbles: true })) })
    }
    await act(async () => host.querySelector('.ct-formulaire').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await pause(); await pause()
    expect(faux.tables.geofences.find(z => z.name === 'Site test')).toMatchObject({ enterprise_id: 'a', latitude: 6.3, longitude: 2.4 })
    await click(host.querySelector('[aria-label="Modifier la zone Site test"]'))
    const nom = host.querySelector('.ct-formulaire input[type="text"]')
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(nom, 'Site modifié'); nom.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => host.querySelector('.ct-formulaire').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await pause(); await pause()
    expect(faux.tables.geofences.find(z => z.id === 'z-new').name).toBe('Site modifié')
    await click(host.querySelector('[aria-label="Éteindre la zone Site modifié"]'))
    expect(faux.tables.geofences.find(z => z.id === 'z-new').is_active).toBe(false)
  })
  it('détache les pointages avant de supprimer une zone confirmée', async () => {
    faux.tables.attendances.push({ id: 'p1', enterprise_id: 'a', geofence_id: 'za' })
    await ouvrir(superAdmin)
    await choisirEntreprise('a')
    await click(host.querySelector('[aria-label="Supprimer la zone Zone A"]'))
    expect(host.textContent).toContain('1 pointage est rattaché')
    expect(faux.tables.geofences.find(z => z.id === 'za')).toBeTruthy()
    await click([...host.querySelectorAll('.ct-formulaire button')].find(b => b.textContent.includes('Supprimer la zone')))
    expect(faux.tables.attendances[0].geofence_id).toBeNull()
    expect(faux.tables.geofences.find(z => z.id === 'za')).toBeFalsy()
    const detach = faux.journal.findIndex(x => x.table === 'attendances' && x.action === 'update')
    const suppression = faux.journal.findIndex(x => x.table === 'geofences' && x.action === 'delete')
    expect(detach).toBeGreaterThanOrEqual(0); expect(suppression).toBeGreaterThan(detach)
  })
  it('reprend une entreprise mémorisée pour le super-admin', async () => {
    localStorage.setItem('selected_enterprise_id', 'b')
    await ouvrir(superAdmin)
    expect(host.querySelector('.se-bande').textContent).toContain('Entreprise B')
    expect(host.textContent).toContain('Zone B')
    expect(host.textContent).not.toContain('Zone A')
  })
  it('déconnecte la session et nettoie le contexte du rail', async () => {
    await ouvrir(admin)
    localStorage.setItem('last_enterprise_id', 'a')
    localStorage.setItem('selected_enterprise_id', 'a')
    await click(host.querySelector('.sb-rail button[aria-label="Déconnexion"]'))
    expect(faux.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(localStorage.getItem('admin')).toBeNull()
    expect(localStorage.getItem('selected_enterprise_id')).toBeNull()
    expect(localStorage.getItem('last_enterprise_id')).toBeNull()
  })
  it('limite un admin à son entreprise et affiche son logo', async () => {
    localStorage.setItem('selected_enterprise_id', 'b')
    await ouvrir(admin)
    expect(host.querySelector('.se-bande').textContent).toContain('Entreprise A')
    expect(host.querySelector('.se-bande img')?.getAttribute('src')).toBe('https://example.test/logo-a.png')
    expect(host.textContent).toContain('Zone A'); expect(host.textContent).not.toContain('Zone B')
    expect(faux.journal.filter(x => ['geofences', 'employees', 'attendances'].includes(x.table)).every(x => x.filtres.enterprise_id === 'a')).toBe(true)
  })
})
