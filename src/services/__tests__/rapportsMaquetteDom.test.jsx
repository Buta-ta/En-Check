// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { ThemeProvider } from '../../contexts/ThemeContext'
import { EntrepriseActiveProvider } from '../../contexts/EntrepriseActiveContext'
import { SidebarProvider } from '../../hooks/useSidebarRepliee'

const donnees = vi.hoisted(() => ({
  rpcEnAttente: null,
  employesEnAttente: null,
  moduleEnAttente: null,
  requetes: [],
  entreprises: [
    { id: 'a', name: 'En-Nous', logo_url: 'https://exemple.supabase.co/storage/v1/object/public/photos/a.png', is_active: true, module_heures_supplementaires: true, module_conges: true, module_fiches_paie: true },
    { id: 'b', name: 'Épicerie du Port', logo_url: 'https://exemple.supabase.co/storage/v1/object/authenticated/photos/b.png', is_active: true, module_heures_supplementaires: false, module_conges: false, module_fiches_paie: false },
  ],
  employes: [
    { id: '1', first_name: 'Emma', last_name: 'Bayle', matricule: 'ENN-0001', enterprise_id: 'a', is_active: true },
    { id: '2', first_name: 'Koné', last_name: 'Komi', matricule: 'PIC-0001', enterprise_id: 'b', is_active: true },
  ],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from(table) {
      const filtres = []
      let colonnes = '*'
      const query = {
        select(champs) { colonnes = champs; donnees.requetes.push({ table, champs }); return this },
        eq(cle, valeur) { filtres.push([cle, valeur]); return this },
        order() { return this },
        in() { return this },
        gte() { return this },
        lte() { return this },
        result() {
          const rows = table === 'enterprises' ? donnees.entreprises : table === 'employees' ? donnees.employes : []
          const filtrees = rows.filter(row => filtres.every(([cle, valeur]) => row[cle] === valeur))
          if (colonnes.includes('*')) return filtrees
          const noms = colonnes.split(',').map(nom => nom.trim())
          return filtrees.map(row => Object.fromEntries(noms.map(nom => [nom, row[nom]])))
        },
        single() {
          const resultat = { data: this.result()[0] || null, error: null }
          if (table === 'enterprises' && filtres.some(([cle, valeur]) => cle === 'id' && valeur === 'a') && donnees.moduleEnAttente) {
            return donnees.moduleEnAttente.then(() => resultat)
          }
          return Promise.resolve(resultat)
        },
        then(resolve, reject) {
          const resultat = { data: this.result(), error: null }
          if (table === 'employees' && filtres.some(([cle, valeur]) => cle === 'enterprise_id' && valeur === 'a') && donnees.employesEnAttente) {
            return donnees.employesEnAttente.then(() => resultat).then(resolve, reject)
          }
          return Promise.resolve(resultat).then(resolve, reject)
        },
      }
      return query
    },
    rpc: () => donnees.rpcEnAttente || Promise.resolve({ data: [], error: null }),
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://exemple.supabase.co/signe-b.png' }, error: null }) }) },
  },
}))
vi.mock('../../services/paiementBulletins', () => ({
  chargerBulletinsPeriode: async () => ({ bulletins: [], paiementConnu: true }),
  resumerPaieParEmploye: () => new Map(),
  libelleMoyen: () => '',
}))

import Rapports from '../../pages/Rapports'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  donnees.rpcEnAttente = null
  donnees.employesEnAttente = null
  donnees.moduleEnAttente = null
  donnees.requetes = []
  localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
})

const rendre = async () => act(async () => root.render(
  <MemoryRouter initialEntries={['/rapports']}>
    <EntrepriseActiveProvider>
      <ThemeProvider><SidebarProvider><Rapports /></SidebarProvider></ThemeProvider>
    </EntrepriseActiveProvider>
  </MemoryRouter>,
))
const bouton = titre => [...host.querySelectorAll('button.rp-sceau')].find(b => b.querySelector('.rp-sceau-titre')?.textContent === titre)
const cliquer = async element => { expect(element).toBeTruthy(); await act(async () => element.click()) }
const choisir = async (element, valeur) => act(async () => {
  element.value = valeur
  element.dispatchEvent(new Event('change', { bubbles: true }))
})
const choisirEntreprise = async (id) => {
  await cliquer(host.querySelector('.se-bande'))
  if (id === 'all') {
    await cliquer(document.querySelector('.se-ligne--toutes'))
    return
  }
  const entreprise = donnees.entreprises.find((ent) => ent.id === id)
  expect(entreprise, `entreprise de test introuvable : ${id}`).toBeTruthy()
  const choix = [...document.querySelectorAll('button.se-ligne')]
    .find((ligne) => ligne.textContent.includes(entreprise.name))
  await cliquer(choix)
}

describe('Rapports : maquette validée et fonctions conservées', () => {
  it('rend le cadre sans bandeau supérieur et place contenu puis aperçu dans la colonne droite', async () => {
    await rendre()
    expect(host.querySelector('.rp-page > .ec-cultural-top')).toBeNull()
    expect(host.querySelectorAll('.ec-cultural-band')).toHaveLength(1)
    expect(host.querySelector('.rp-pied .ec-cultural-bottom')?.dataset.culturalMotif).toBe('bogolan')
    expect(host.querySelector('.rp-entete h1')?.textContent).toBe('Rapports')
    const colonnes = host.querySelectorAll('.rp-atelier > .rp-colonne')
    expect(colonnes).toHaveLength(2)
    expect(colonnes[0].querySelector('.rp-cartouche')).not.toBeNull()
    expect([...colonnes[1].children].map(el => el.className)).toEqual(['rp-marge', 'rp-apercu'])
    expect(colonnes[1].textContent).toContain('Aucun aperçu pour l’instant.')
    expect(host.querySelectorAll('.rp-export')).toHaveLength(3)
    expect(host.querySelectorAll('.rp-export[data-ton="principal"]')).toHaveLength(1)
  })

  it('actualise la liste des contenus et les sous-options des jours fériés', async () => {
    await rendre()
    const retards = bouton('Retards')
    expect(retards.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.rp-marge').textContent).toContain('Retards (planning requis)')
    await cliquer(retards)
    expect(retards.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('.rp-marge').textContent).not.toContain('Retards (planning requis)')
    expect(host.querySelector('.rp-note')).toBeNull()
    await cliquer(bouton('Jours fériés'))
    expect(bouton('Fériés travaillés').getAttribute('aria-pressed')).toBe('true')
    await cliquer(bouton('Fériés travaillés'))
    expect(bouton('Fériés travaillés').getAttribute('aria-pressed')).toBe('false')
    await cliquer(bouton('Jours fériés'))
    expect(host.querySelector('.rp-sous-sceaux')).toBeNull()
  })

  it('filtre les employés, respecte le périmètre et rend visibles les modules désactivés', async () => {
    await rendre()
    const recherche = host.querySelector('input[placeholder="Nom ou matricule"]')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(recherche, 'PIC-0001')
      recherche.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const sujet = host.querySelector('.rp-select-employe')
    expect(sujet.textContent).toContain('Komi')
    expect(sujet.textContent).not.toContain('Bayle')
    await choisir(sujet, '2')
    expect(host.querySelector('.rp-sujet-note').textContent).toContain('PIC-0001')
    expect(recherche.value).toBe('')
    await choisirEntreprise('a')
    expect(sujet.value).toBe('tous')
    expect(sujet.textContent).toContain('Bayle')
    expect(sujet.textContent).not.toContain('Komi')
    await choisirEntreprise('b')
    expect(bouton('Paie').disabled).toBe(true)
    expect(bouton('Paie').textContent).toContain('Module non activé')
    expect(bouton('Heures supplémentaires').disabled).toBe(true)
  })

  it('garde le périmètre entreprise pour un administrateur non super-admin', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'a', selectedEnterprise: { id: 'a', name: 'En-Nous' } }))
    await rendre()
    expect(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]')).toBeNull()
    expect(host.querySelector('.rp-seuil-nom').textContent).toBe('En-Nous')
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Bayle')
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Komi')
    expect(bouton('Paie').disabled).toBe(false)
  })

  it('actualise réellement l’aperçu sans inventer de données', async () => {
    await rendre()
    await cliquer(host.querySelector('.rp-actualiser'))
    expect(host.querySelector('.rp-apercu-vide')).toBeNull()
    expect(host.querySelector('.rp-mesures')).not.toBeNull()
    expect(host.querySelector('.rp-apercu').textContent).toContain('2')
    expect(host.querySelector('.rp-apercu').textContent).toContain('sans planning')
  })

  it('rend le rail partagé, la navigation courante et la bascule du thème', async () => {
    await rendre()
    expect(host.querySelector('.coque-admin > .sb > .sb-rail')).not.toBeNull()
    expect(host.querySelector('.coque-admin > .coque-admin-page > .rp-page')).not.toBeNull()
    expect(host.querySelector('.sb-rail-item[aria-label="Rapports"]')?.getAttribute('aria-current')).toBe('true')
    expect(host.querySelector('.sb-lien[href="/rapports"]')?.getAttribute('aria-current')).toBe('page')
    const theme = host.querySelector('.sb-rail button[aria-label="Passer en mode sombre"]')
    await cliquer(theme)
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(host.querySelector('.sb-rail button[aria-label="Passer en mode clair"]')).not.toBeNull()
    expect(host.querySelector('.rp-entete button[role="switch"]')).toBeNull()
  })

  it('affiche les logos public et signé dans la liste, puis celui de l’entreprise choisie', async () => {
    await rendre()
    expect(host.querySelector('.se-bande').textContent).toContain('Toutes')
    expect(donnees.requetes).toContainEqual({ table: 'enterprises', champs: '*' })
    await cliquer(host.querySelector('.se-bande'))
    const liste = document.querySelector('.se-liste')
    expect(liste).not.toBeNull()
    const images = [...liste.querySelectorAll('img')].map(image => image.getAttribute('src'))
    expect(images).toContain(donnees.entreprises[0].logo_url)
    expect(images).toContain('https://exemple.supabase.co/signe-b.png')
    await cliquer([...liste.querySelectorAll('button.se-ligne')].find(el => el.textContent.includes('En-Nous')))
    expect(host.querySelector('.se-bande').textContent).toContain('En-Nous')
    expect(host.querySelector('.se-bande img')?.getAttribute('src')).toBe(donnees.entreprises[0].logo_url)
    expect(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]')).toBeNull()
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Bayle')
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Komi')
    const img = host.querySelector('.se-bande img')
    await act(async () => img.dispatchEvent(new Event('load')))
    expect(img.style.display).not.toBe('none')
    await act(async () => img.dispatchEvent(new Event('error')))
    expect(host.querySelector('.se-bande .se-rond-initiale').textContent).toBe('E')
  })

  it('le rail commande le périmètre et permet le retour à toutes les entreprises', async () => {
    await rendre()
    await choisirEntreprise('b')
    expect(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]')).toBeNull()
    expect(host.querySelector('.se-bande').textContent).toContain('Épicerie du Port')
    expect(host.querySelector('.se-bande img')?.getAttribute('src')).toBe('https://exemple.supabase.co/signe-b.png')
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Komi')
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Bayle')
    await choisirEntreprise('all')
    expect(host.querySelector('.se-bande').textContent).toContain('Toutes')
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Bayle')
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Komi')
  })

  it('retire du rapport les options dont le module est indisponible dans la nouvelle entreprise', async () => {
    await rendre()
    await choisirEntreprise('a')
    await cliquer(bouton('Heures supplémentaires'))
    await cliquer(bouton('Absences'))
    expect(bouton('Heures supplémentaires').getAttribute('aria-pressed')).toBe('true')
    expect(bouton('Absences').getAttribute('aria-pressed')).toBe('true')
    expect(bouton('Paie').getAttribute('aria-pressed')).toBe('true')
    await choisirEntreprise('b')
    for (const nom of ['Heures supplémentaires', 'Absences', 'Paie']) {
      expect(bouton(nom).disabled).toBe(true)
      expect(bouton(nom).getAttribute('aria-pressed')).toBe('false')
    }
    expect(host.querySelector('.rp-marge').textContent).not.toContain('Bulletins et paiements')
  })

  it('ne permet pas à un admin simple de parcourir les autres entreprises et montre son logo', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'a' }))
    await rendre()
    const bande = host.querySelector('.se-bande')
    expect(bande.disabled).toBe(true)
    expect(bande.textContent).toContain('En-Nous')
    expect(bande.querySelector('img')?.getAttribute('src')).toBe(donnees.entreprises[0].logo_url)
    expect(host.querySelector('.rp-seuil-nom').textContent).toBe('En-Nous')
    await cliquer(bande)
    expect(document.querySelector('.se-liste')).toBeNull()
    expect(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]')).toBeNull()
  })

  it('ne charge aucun employé pour un administrateur sans entreprise', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin' }))
    await rendre()
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Bayle')
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Komi')
    expect(donnees.requetes.filter(requete => requete.table === 'employees')).toHaveLength(0)
  })

  it('déconnecte par le rail en effaçant la session administrateur', async () => {
    localStorage.setItem('last_enterprise_id', 'a')
    await rendre()
    await cliquer(host.querySelector('.sb-rail button[aria-label="Déconnexion"]'))
    expect(localStorage.getItem('admin')).toBeNull()
    expect(localStorage.getItem('last_enterprise_id')).toBeNull()
  })

  it('efface l’aperçu précédent et ignore une réponse arrivée après le changement de périmètre', async () => {
    await rendre()
    await cliquer(host.querySelector('.rp-actualiser'))
    expect(host.querySelector('.rp-mesures')).not.toBeNull()
    await choisirEntreprise('a')
    expect(host.querySelector('.rp-apercu-vide')).not.toBeNull()
    let terminer
    donnees.rpcEnAttente = new Promise(resolve => { terminer = resolve })
    await cliquer(host.querySelector('.rp-actualiser'))
    expect(host.querySelector('.rp-actualiser').disabled).toBe(true)
    await choisirEntreprise('b')
    expect(host.querySelector('.rp-actualiser').disabled).toBe(false)
    await act(async () => { terminer({ data: [], error: null }); await donnees.rpcEnAttente })
    expect(host.querySelector('.rp-apercu-vide')).not.toBeNull()
    expect(host.querySelector('.rp-mesures')).toBeNull()
  })

  it('ignore les chargements tardifs des employés et modules d’une entreprise quittée', async () => {
    await rendre()
    let relacherEmployes, relacherModules
    donnees.employesEnAttente = new Promise(resolve => { relacherEmployes = resolve })
    donnees.moduleEnAttente = new Promise(resolve => { relacherModules = resolve })
    await choisirEntreprise('a')
    await choisirEntreprise('b')
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Komi')
    expect(bouton('Heures supplémentaires').disabled).toBe(true)
    await act(async () => { relacherEmployes(); relacherModules(); await Promise.all([donnees.employesEnAttente, donnees.moduleEnAttente]) })
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Komi')
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Bayle')
    expect(bouton('Heures supplémentaires').disabled).toBe(true)
    expect(bouton('Paie').disabled).toBe(true)
  })

  it('conserve le cadre aligné et une disposition empilée sur mobile', () => {
    const css = readFileSync('src/pages/Rapports.css', 'utf8')
    expect(css).toMatch(/\.rp-entete \{[^}]*width: min\(1432px, calc\(100% - 2 \* var\(--charte-espace-5\)\)\)/)
    expect(css).toMatch(/\.rp-atelier \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
    expect(css).toMatch(/@media \(max-width: 980px\)[\s\S]*?\.rp-atelier \{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
    expect(css).toMatch(/@media \(max-width: 650px\)[\s\S]*?\.rp-page \.rp-select-employe[^}]*font-size: 16px/)
    expect(css).toMatch(/\.rp-page[\s\S]*?:focus-visible \{[^}]*outline:/)
  })
})
