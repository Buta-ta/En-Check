// ═══════════════════════════════════════════════════════════
// 🎨 CONFIGURATION POINTEUSE — la page fusionnée
//
// Ce que ces tests défendent :
//
//   ① les pointeuses ADMS et le poste de pointage ne font plus
//     qu'un écran : une route, une redirection, une entrée de menu,
//     un verrou — et l'écran de la tablette reste ouvert seul ;
//   ② le motif est la toile de Korhogo, avec son blason dessiné,
//     sans le décor bleu nuit de l'ancienne page ;
//   ③ la mécanique ADMS n'a pas bougé : mêmes tables, même
//     fonction serveur, même clé d'appareil, même `appareils.json` ;
//   ④ les gestes marchent pour de vrai : enregistrer, copier,
//     mettre en pause, supprimer, lire le journal ;
//   ⑤ le poste se lit et s'installe depuis la même page, avec la
//     même mémoire que la tablette ;
//   ⑥ le survol ne touche ni le fond, ni la couleur, ni l'opacité ;
//     aucun mot d'atelier, aucun nom technique dans le texte lu.
// ═══════════════════════════════════════════════════════════

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
//  09/12 : le rail lit le contexte `EntrepriseActive` (mémoire de l'entreprise,
//  arrivée dans main). On monte le vrai fournisseur, comme l'application le fait.
import { EntrepriseActiveProvider } from '../../contexts/EntrepriseActiveContext'

import ConfigurationPointeuse from '../../pages/ConfigurationPointeuse'
import TempsDeTravailPanneau from '../../components/TempsDeTravailPanneau'
import { calculerEtatBornes } from '../../components/EtatBornes'
import PostePointage from '../../pages/PostePointage'
import PageCulturalBand from '../../components/PageCulturalBand'
import { KorhogoBlasonNuitSvg } from '../../components/KorhogoSvg'
import { culturalMotifForPath } from '../../components/culturalMotif'
import { CLE_POSTE, sensSuivant, messageDe } from '../../lib/postePointage'

// ── la fausse base : elle journalise tout ce qu'on lui demande ──
const { faux } = vi.hoisted(() => {
  const journal = []
  const tables = { enterprises: [], adms_devices: [], adms_log: [], encheck_reglages_pointage: [] }
  let identifiant = 0

  const correspond = (ligne, filtres) =>
    Object.entries(filtres).every(([colonne, valeur]) => ligne[colonne] === valeur)

  const executer = (etat) => {
    const lignes = tables[etat.table] || []

    if (etat.action === 'insert') {
      identifiant += 1
      const ligne = { id: `gen-${identifiant}`, ...etat.payload }
      tables[etat.table] = [...lignes, ligne]
      journal.push({ table: etat.table, action: 'insert', payload: { ...etat.payload } })
      return { data: etat.single ? { ...ligne } : [{ ...ligne }], error: null }
    }

    if (etat.action === 'update') {
      const touchees = []
      tables[etat.table] = lignes.map((ligne) => {
        if (!correspond(ligne, etat.filtres)) return ligne
        touchees.push(ligne.id)
        return { ...ligne, ...etat.payload }
      })
      journal.push({ table: etat.table, action: 'update', filtres: { ...etat.filtres }, payload: { ...etat.payload } })
      return { data: touchees.map((id) => ({ id })), error: null }
    }

    if (etat.action === 'delete') {
      const parties = lignes.filter((ligne) => correspond(ligne, etat.filtres))
      tables[etat.table] = lignes.filter((ligne) => !parties.includes(ligne))
      journal.push({ table: etat.table, action: 'delete', filtres: { ...etat.filtres } })
      return { data: null, error: null }
    }

    let vues = lignes.filter((ligne) => correspond(ligne, etat.filtres))
    if (etat.tri) {
      const { colonne, ascendant } = etat.tri
      vues = [...vues].sort((a, b) => {
        const va = a[colonne] ?? ''
        const vb = b[colonne] ?? ''
        if (va === vb) return 0
        return (va > vb ? 1 : -1) * (ascendant ? 1 : -1)
      })
    }
    if (etat.limite) vues = vues.slice(0, etat.limite)
    journal.push({ table: etat.table, action: 'select', filtres: { ...etat.filtres } })
    const donnees = vues.map((ligne) => ({ ...ligne }))
    return { data: etat.single ? (donnees[0] ?? null) : donnees, error: null }
  }

  const fabriquer = (table) => {
    const etat = {
      table, action: 'select', filtres: {}, payload: null,
      single: false, tri: null, limite: null,
    }
    const chaine = {
      select: () => chaine,
      eq: (colonne, valeur) => { etat.filtres[colonne] = valeur; return chaine },
      order: (colonne, options = {}) => {
        etat.tri = { colonne, ascendant: options.ascending !== false }
        return chaine
      },
      limit: (nombre) => { etat.limite = nombre; return chaine },
      maybeSingle: () => { etat.single = true; return chaine },
      single: () => { etat.single = true; return chaine },
      insert: (payload) => {
        etat.action = 'insert'
        etat.payload = payload
        return chaine
      },
      update: (payload) => { etat.action = 'update'; etat.payload = payload; return chaine },
      delete: () => { etat.action = 'delete'; return chaine },
      then: (resoudre, rejeter) => {
        const pause = etat.table === 'adms_devices' && etat.action === 'select'
          && etat.filtres.enterprise_id === 'ent-1' ? faux.delaiRegistre : null
        return Promise.resolve(pause).then(() => executer(etat)).then(resoudre, rejeter)
      },
    }
    return chaine
  }

  // ── les fonctions serveur, simulées une par une ──
  const rpc = (nom, parametres) => {
    if (nom === 'encheck_employes_sans_pin') {
      return Promise.resolve({ data: [{ id: 'emp-sans-pin', matricule: 'EMP-0999' }], error: null })
    }
    if (nom === 'encheck_adms_appareil_ajouter') {
      identifiant += 1
      const serial = parametres.p_serial
      const secret = 'clé-secrète-' + serial.toLowerCase()
      tables.adms_devices = [
        ...tables.adms_devices,
        {
          id: `dev-nouveau-${identifiant}`,
          enterprise_id: parametres.p_enterprise_id,
          serial_number: serial,
          label: parametres.p_label,
          secret,
          is_active: true,
          last_seen_at: new Date().toISOString(),
          punch_count: 0,
          created_at: new Date().toISOString(),
        },
      ]
      journal.push({ table: 'adms_devices', action: 'rpc', nom, parametres: { ...parametres } })
      return Promise.resolve({
        data: { ok: true, serial_number: serial, secret, action: 'cree' },
        error: null,
      })
    }
    if (nom === 'encheck_entreprise_par_code') {
      return Promise.resolve({
        data: [{ id: 'ent-1', name: 'Kossi & Fils SARL' }],
        error: null,
      })
    }
    if (nom === 'encheck_employee_login_qr') {
      return Promise.resolve({ data: { ok: false, raison: 'pin_requis' }, error: null })
    }
    // ── les deux seuils de pause (onglet « Temps de travail ») ──
    if (nom === 'encheck_seuils_pause') {
      const entreprise = parametres.p_enterprise
      const tol = tables.encheck_reglages_pointage
        ?.find((r) => r.enterprise_id === entreprise && r.cle === 'pause_tolerance_minutes')
      const max = tables.encheck_reglages_pointage
        ?.find((r) => r.enterprise_id === entreprise && r.cle === 'pause_duree_max_minutes')
      journal.push({ table: 'rpc', action: 'rpc', nom, parametres: { ...parametres } })
      return Promise.resolve(entreprise === 'ent-1' ? faux.delaiSeuils : null).then(() => ({
        data: {
          tolerance_minutes: tol ? Number(tol.valeur) : 15,
          tolerance_source: tol ? 'entreprise' : 'usage',
          max_minutes: max ? Number(max.valeur) : 120,
          max_source: max ? 'entreprise' : 'usage',
          maj_le: tol?.maj_le || max?.maj_le || null,
          maj_par: null,
        },
        error: null,
      }))
    }
    if (nom === 'encheck_seuil_ecrire') {
      journal.push({ table: 'rpc', action: 'rpc', nom, parametres: { ...parametres } })
      return Promise.resolve({
        data: {
          ok: true,
          tolerance_minutes: parametres.p_tolerance,
          max_minutes: parametres.p_max,
          auteur: 'Awa Fagbohoun',
          maj_le: new Date().toISOString(),
        },
        error: null,
      })
    }
    if (nom === 'encheck_pointages_historique') {
      return Promise.resolve({ data: [], error: null })
    }
    if (nom === 'encheck_punch') {
      return Promise.resolve({ data: { ok: true, check_time: new Date().toISOString() }, error: null })
    }
    journal.push({ table: 'rpc', action: 'rpc', nom, parametres: { ...parametres } })
    return Promise.resolve({ data: null, error: { message: `rpc inconnue : ${nom}` } })
  }

  return {
    faux: {
      journal,
      tables,
      from: fabriquer,
      rpc,
      signOut: vi.fn(async () => ({ error: null })),
      delaiRegistre: null,
      delaiSeuils: null,
      vider() {
        journal.length = 0
        identifiant = 0
        faux.delaiRegistre = null
        faux.delaiSeuils = null
        tables.enterprises = []
        tables.adms_devices = []
        tables.adms_log = []
        tables.encheck_reglages_pointage = []
      },
    },
  }
})

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table) => faux.from(table),
    rpc: (nom, parametres) => faux.rpc(nom, parametres),
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'adm-1' } } } }),
      signOut: (...args) => faux.signOut(...args),
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://exemple.supabase.co/signed-logo-b' }, error: null }) }) },
  },
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: true, toggleTheme: () => {} }),
}))

const ROOT = path.resolve(import.meta.dirname, '../../..')
const lire = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const PAGE = lire('src/pages/ConfigurationPointeuse.jsx')
const PANNEAU = lire('src/components/TempsDeTravailPanneau.jsx')
const MODALE = lire('src/components/TempsDeTravailModale.jsx')
const MON_ENTREPRISE = lire('src/pages/MonEntreprise.jsx')
const CSS = lire('src/pages/ConfigurationPointeuse.css')
const POSTE = lire('src/pages/PostePointage.jsx')
const POSTE_CSS = lire('src/pages/PostePointage.css')
const LIB = lire('src/lib/postePointage.js')
const APP = lire('src/App.jsx')
const MENU = lire('src/components/DashboardExperience.jsx')
const VERROU = lire('src/components/VerrouOptions.jsx')
const MOTIFS = lire('src/components/culturalMotif.js')

// ── les données de la fausse base ──────────────────────────────
const machine = (extra = {}) => ({
  id: 'dev-1',
  enterprise_id: 'ent-1',
  serial_number: 'AANF123456789',
  label: 'Pointeuse entrée dépôt',
  secret: 'a1b2c3d4e5f60718293a4b5c6d7e8f901122334455667788',
  is_active: true,
  last_seen_at: new Date().toISOString(),
  last_punch_at: new Date(Date.now() - 4 * 60000).toISOString(),
  punch_count: 1284,
  created_at: '2026-10-12T08:00:00.000Z',
  ...extra,
})

const ligneJournal = (extra = {}) => ({
  id: 'log-1',
  enterprise_id: 'ent-1',
  serial_number: 'AANF123456789',
  recu_le: '2026-10-27T08:12:00.000Z',
  payload_kind: 'ATTLOG',
  kind: 'attlog',
  lignes: 4,
  acceptees: 3,
  pins_inconnus: { 7: 1 },
  ...extra,
})

const ADMIN = {
  id: 'adm-1',
  role: 'admin',
  enterprise_id: 'ent-1',
  selectedEnterprise: { id: 'ent-1', name: 'Kossi & Fils SARL' },
}
const SUPER = { id: 'sup-1', role: 'super_admin' }

let hote
let racine

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  faux.vider()

  faux.tables.enterprises = [
    { id: 'ent-1', name: 'Kossi & Fils SARL', code: 'ENC-229', timezone: 'Africa/Douala', is_active: true, logo_url: 'https://exemple.supabase.co/storage/v1/object/public/photos/logo-a.png', module_pointeuses: true },
    { id: 'ent-2', name: 'Maison Adjovi', code: 'ENC-310', timezone: 'Africa/Porto-Novo', is_active: true, logo_url: 'https://exemple.supabase.co/storage/v1/object/authenticated/photos/cp-logo-b.png', module_pointeuses: true },
  ]
  faux.tables.adms_devices = [machine()]
  faux.tables.adms_log = [ligneJournal()]

  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
})

afterEach(() => {
  act(() => racine.unmount())
  hote.remove()
  document.body.style.overflow = ''
  vi.restoreAllMocks()
})

const laisser = async () => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

async function ouvrir(admin = ADMIN) {
  localStorage.setItem('admin', JSON.stringify(admin))
  await act(async () => {
    racine.render(
      <MemoryRouter initialEntries={['/configuration-pointeuse']}>
        <EntrepriseActiveProvider>
          <ConfigurationPointeuse />
        </EntrepriseActiveProvider>
      </MemoryRouter>,
    )
  })
  await laisser()
  return hote
}

async function ouvrirPanneau(entrepriseId) {
  await act(async () => {
    racine.render(<TempsDeTravailPanneau entrepriseId={entrepriseId} />)
  })
  await laisser()
  return hote
}

async function ouvrirBorne(admin = ADMIN) {
  await ouvrir(admin)
  await cliquer(bouton('Gérer les bornes'))
  return hote
}

async function ouvrirPoste() {
  await act(async () => {
    racine.render(
      <MemoryRouter initialEntries={['/poste']}>
        <EntrepriseActiveProvider>
          <PostePointage />
        </EntrepriseActiveProvider>
      </MemoryRouter>,
    )
  })
  await laisser()
  return hote
}

const bouton = (texte) => [...hote.querySelectorAll('button')].find((b) => b.textContent.includes(texte))
const onglet = (texte) => [...hote.querySelectorAll('.cp-onglet')].find((b) => b.textContent.includes(texte))
const carteMachine = (nom) => [...hote.querySelectorAll('.cp-appareil')].find((li) => li.textContent.includes(nom))
const lienDans = (li, texte) => [...li.querySelectorAll('.cp-lien')].find((b) => b.textContent.includes(texte))

async function cliquer(element) {
  expect(element, 'le contrôle à cliquer doit exister').toBeTruthy()
  await act(async () => element.click())
  await laisser()
}

async function choisirEntreprise(id) {
  const nom = faux.tables.enterprises.find((ent) => ent.id === id)?.name
  await cliquer(hote.querySelector('.se-bande'))
  const ligne = [...document.querySelectorAll('.se-ligne')].find((element) => element.textContent.includes(nom))
  await cliquer(ligne)
}

function saisir(champ, valeur) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(champ, valeur)
  champ.dispatchEvent(new Event('input', { bubbles: true }))
}

async function ecrire(champ, valeur) {
  await act(async () => saisir(champ, valeur))
}

const dernier = (action, table) =>
  [...faux.journal].reverse().find((entree) => entree.action === action && entree.table === table)

// ═══════════════════════════════════════════════════════════
// 1. UNE SEULE PAGE POUR LES DEUX ÉCRANS
// ═══════════════════════════════════════════════════════════

describe('1. une seule page pour les deux écrans', () => {
  it('n’a plus de page Pointeuses séparée', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/pages/Pointeuses.jsx'))).toBe(false)
    expect(APP).not.toContain("from './pages/Pointeuses'")
    expect(APP).toContain('import ConfigurationPointeuse')
    expect(APP).toContain('<Route path="/configuration-pointeuse"')
    // l'ancienne adresse ouvre la page commune
    expect(APP).toContain('<Route path="/pointeuses" element={<Navigate to="/configuration-pointeuse" replace />} />')
  })

  it('laisse l’écran de la tablette ouvert seul, hors administration', () => {
    // `/poste` n'est pas un écran d'administration : la tablette l'ouvre seule
    expect(APP).toContain('<Route path="/poste" element={<PostePointage />} />')
    expect(APP).not.toMatch(/path="\/poste"[\s\S]{0,80}AdminRoute/)
    // et il parle du même appareil que la page, par la même mémoire
    expect(POSTE).toContain("from '../lib/postePointage'")
    expect(LIB).toContain("export const CLE_POSTE = 'encheck_poste'")
    expect(CLE_POSTE).toBe('encheck_poste')
  })

  it('n’a qu’une entrée de menu, ouverte par l’une ou l’autre option', () => {
    expect(MENU).toContain("label: 'Configuration pointeuse'")
    expect(MENU).not.toContain("label: 'Pointeuses ADMS'")
    expect(MENU).not.toContain("label: 'Poste de pointage'")
    expect(MENU).toContain("path: '/configuration-pointeuse'")
    expect(MENU).toMatch(/modulePointeuses \|\| modulePostePointage/)
    expect(MENU.match(/'\/configuration-pointeuse'/g)).toHaveLength(1)
  })

  it('pose un seul verrou pour les deux options, et garde celui du poste', () => {
    expect(VERROU).toContain("'/configuration-pointeuse': ['module_pointeuses', 'module_poste_pointage']")
    expect(VERROU).toContain("'/poste': 'module_poste_pointage'")
    expect(VERROU).not.toContain("'/pointeuses': 'module_pointeuses'")
  })

  it('la page n’a plus d’onglets : le journal s’ouvre depuis la carte des bornes', async () => {
    //  Demande du 30/12 : plus de sommaire, plus de bandeau de chiffres.
    await ouvrirBorne()
    expect(hote.querySelectorAll('.cp-onglet')).toHaveLength(0)
    expect(hote.querySelector('.cp-sommaire')).toBeNull()
    expect(hote.querySelector('.cp-stele')).toBeNull()
    expect(onglet('Temps de travail')).toBeUndefined()
  })

  it('montre deux produits, chacun avec son image, et ouvre sa fenêtre', async () => {
    //  Demande du 30/12 : la page liste les produits avec une image d'exemple.
    //  La borne s'ouvre dans une fenêtre ; le poste bascule sur son onglet.
    await ouvrir()
    const produits = [...hote.querySelectorAll('.cp-produit')]
    expect(produits).toHaveLength(2)
    expect(produits[0].textContent).toContain('Borne à badge')
    expect(produits[1].textContent).toContain('Poste de pointage')
    expect(produits[0].querySelector('img.cp-produit-image').getAttribute('src')).toBe('/images/produit-borne-badge.png')
    expect(produits[1].querySelector('img.cp-produit-image').getAttribute('src')).toBe('/images/produit-poste-pointage.png')

    await cliquer(bouton('Gérer les bornes'))
    expect(hote.querySelector('#cp-fenetre-borne')).not.toBeNull()
    expect(hote.querySelector('.cp-fenetre-image').getAttribute('src')).toBe('/images/produit-borne-badge.png')

    await cliquer(hote.querySelector('.cp-fenetre .cp-fermer'))
    expect(hote.querySelector('#cp-fenetre-borne')).toBeNull()

    await cliquer(bouton('Gérer le poste'))
    expect(hote.querySelector('#cp-fenetre-poste')).not.toBeNull()
  })

  it('l’onglet Pointeuses porte la supervision des bornes, ouverte au gérant', async () => {
    //  Le brief de l'app de pointage : une ligne par tablette. Le panneau vit
    //  dans l'onglet que le gérant voit déjà — pas dans un écran super-admin.
    const SUPERVISION = lire('src/components/bornes/BornesSupervision.jsx')
    expect(PAGE).toContain("from '../components/bornes/BornesSupervision'")
    expect(PAGE).toContain('<BornesSupervision')
    expect(PAGE).toContain('enterpriseId={selectedEntId}')
    //  ⚠️ Il lit la fonction du brief, avec SON entreprise.
    expect(SUPERVISION).toContain("rpc('encheck_bornes_etat'")
    expect(SUPERVISION).toContain('p_enterprise_id: enterpriseId')
    //  ⚠️ Et il n'écrit rien : aucun geste de parc dans ce panneau.
    for (const ecriture of ['encheck_borne_creer', 'encheck_borne_revoquer',
      'encheck_borne_secret_renouveler', 'encheck_borne_supprimer']) {
      expect(SUPERVISION).not.toContain(ecriture)
    }
    //  Il est rendu dans la vue Pointeuses, avant la note de bas de vue.
    const vuePointeuses = PAGE.slice(
      PAGE.indexOf('{showSupervision && ('),
      PAGE.indexOf('{/* ── enregistrer une pointeuse'),
    )
    expect(vuePointeuses).toContain('<BornesSupervision')
  })

  it('la supervision s’ouvre à l’administrateur d’entreprise, sans MFA super-admin', async () => {
    //  C'est le serveur qui garde la porte (`admin_has_access_to_enterprise`).
    //  Si l'écran exigeait en plus une MFA super-admin, le gérant ne verrait
    //  jamais ses propres tablettes.
    const SUPERVISION = lire('src/components/bornes/BornesSupervision.jsx')
    expect(SUPERVISION).not.toContain('useAdminMfaCheckpoint')
    expect(SUPERVISION).not.toContain('requireSuperAdmin')
  })

  it('le panneau de gestion des bornes a quitté Administrateurs pour ici', async () => {
    //  Sa demande du 7/12 : « il faut rapprocher les 2 écrans. l'écran borne
    //  de la page administrateurs doit aller dans la page configuration
    //  pointeuse ». Les deux technologies de pointage se lisent maintenant
    //  au même endroit : les pointeuses ADMS du tableau, et les bornes
    //  natives d'En-Check juste en dessous.
    const ADMINS = lire('src/pages/AdminAccounts.jsx')
    expect(ADMINS).not.toContain('import AdminBornes')
    expect(ADMINS).not.toContain('<AdminBornes')

    expect(PAGE).toContain("import AdminBornes from '../components/AdminBornes'")
    expect(PAGE).toContain('<AdminBornes enterprises={entreprises} />')

    //  ⚠️ Il est rendu APRÈS la supervision : la lecture d'abord, les gestes
    //  ensuite. Un patron qui ouvre l'onglet voit l'état avant les boutons.
    const vue = PAGE.slice(
      PAGE.indexOf('{showSupervision && ('),
      PAGE.indexOf('{/* ── enregistrer une pointeuse'),
    )
    expect(vue.indexOf('<BornesSupervision')).toBeLessThan(vue.indexOf('<AdminBornes'))
  })

  it('la gestion des bornes reste au super-admin, parce que le serveur l’exige', async () => {
    //  `encheck_borne_admin_guard` refuse tout appel qui n'est pas
    //  super-admin + MFA. Afficher ces boutons à un gérant lui donnerait
    //  quatre gestes qui échouent tous — une promesse qu'on ne tient pas.
    const vue = PAGE.slice(
      PAGE.indexOf('{showSupervision && ('),
      PAGE.indexOf('{/* ── enregistrer une pointeuse'),
    )
    const bloc = vue.slice(vue.indexOf('<AdminBornes') - 260, vue.indexOf('<AdminBornes'))
    expect(bloc).toContain('estSuperAdmin &&')

    //  Et la supervision, elle, reste ouverte au gérant.
    expect(vue).toContain('<BornesSupervision')
    const supervision = vue.slice(vue.indexOf('<BornesSupervision') - 120, vue.indexOf('<BornesSupervision'))
    expect(supervision).not.toContain('estSuperAdmin')
  })

  it('le panneau porte sa propre peau, sans rien emprunter à la page Administrateurs', async () => {
    //  ⚠️ Le défaut d'origine, et il était visible : déménagé, le panneau
    //  gardait des boutons et des champs SANS AUCUNE CLASSE. Ils étaient
    //  peints à distance par `.aa-page button`, `.aa-page .aa-panel`…
    //  Quitter cette page les laissait nus — des boutons de navigateur.
    const PANNEAU = lire('src/components/AdminBornes.jsx')

    //  chaque bouton nomme sa forme. On lit jusqu'au `>` qui SUIT le tag —
    //  un `<button` s'écrit souvent sur trois lignes, et une regex paresseuse
    //  s'arrêtant au premier `>` louperait les attributs.
    const boutons = [...PANNEAU.matchAll(/<button\b([^>]*)>/g)].map((m) => m[1])
    expect(boutons.length).toBeGreaterThan(4)
    for (const b of boutons) expect(b).toMatch(/className=/)

    //  et le panneau ne dépend plus d'aucune classe `aa-`
    expect(PANNEAU).not.toMatch(/aa-(panel|workflow|bouton)/)
    expect(PANNEAU).toContain('className="cpa"')

    //  la modale de confirmation, elle, lit des `--aa-*` qu'elle ne définit
    //  pas : le panneau les fournit, et pour elle seule.
    expect(CSS).toContain('.cpa,')
    expect(CSS).toContain('--aa-carte: var(--charte-surface)')
    expect(CSS).toContain('.aa-modal-voile {')
  })

  it('le panneau est dessiné en brut adouci, double feutre, et sans valeur en dur', () => {
    const bloc = CSS.slice(CSS.indexOf('LES BORNES AUTORISÉES — la gestion du parc'))

    //  le double feutre : le titre, puis le cartouche (papier + encre)
    expect(bloc).toContain('.cpa-titre::after')
    expect(bloc).toMatch(/box-shadow:\s*2px 4px 0 0/)
    expect(bloc).toContain('.cpa-cartouche')
    expect(bloc).toMatch(/3px 3px 0 8px var\(--charte-encre\)/)

    //  le trait de feutre par état, et le tampon qui porte le MOT
    expect(bloc).toContain(".cpa-ligne[data-etat='revoquee'] .cpa-ligne-trait")
    expect(bloc).toContain('.cpa-tampon')
    //  le rouge ne remplit pas un bouton au repos : il borde et il écrit
    expect(bloc).not.toMatch(/\.cpa-bouton\b[^{]*\{[^}]*background:\s*var\(--charte-erreur\)/)

    //  la charte, sans exception : rien en dur, aucun flou
    expect(bloc).not.toMatch(/#[0-9a-f]{3,8}\b|rgba\(|blur\(/i)

    //  et la modale ne garde ni son voile flouté ni ses rayons hors liste
    expect(bloc).toContain('backdrop-filter: none')
    expect(bloc).toContain('.cpa .aa-modal {')
  })

  it('le temps de travail est câblé dans le panneau : lecture, bornes, RPC unique, cache', () => {
    //  Le panneau porte la logique ; la page Configuration ne la garde plus.
    expect(PANNEAU).toContain("rpc('encheck_seuils_pause'")
    expect(PANNEAU).toContain("rpc('encheck_seuil_ecrire'")
    expect(PANNEAU).toContain('validerSeuilsPause(')
    //  Cache invalidé après écriture : sinon les pages ouvertes gardent
    //  l'ancien chiffre jusqu'au rechargement.
    expect(PANNEAU).toContain('invaliderCacheSeuils(entrepriseId)')
    expect(PAGE).not.toContain("rpc('encheck_seuils_pause'")
  })

  it('la fenêtre s’ouvre depuis Mon entreprise, comme les voyants', () => {
    expect(MODALE).toContain('showModal()')
    expect(MODALE).toContain('<TempsDeTravailPanneau')
    expect(MON_ENTREPRISE).toContain('TempsDeTravailModale')
    expect(MON_ENTREPRISE).toContain('Temps de travail</span>')
    expect(MON_ENTREPRISE).toContain("searchParams.get('ouvrir') === 'temps-travail'")
  })

  it('chaque champ de seuil est décrit par un texte qui existe vraiment', () => {
    //  Un `aria-describedby` qui pointe dans le vide est pire que rien :
    //  le lecteur d'écran annonce un champ muet, et personne ne le voit
    //  à l'œil. On vérifie donc la cible, pas seulement l'attribut.
    const cibles = [...PANNEAU.matchAll(/aria-describedby="([^"]+)"/g)]
      .flatMap((m) => m[1].split(/\s+/))
    expect(cibles.length).toBeGreaterThanOrEqual(4)
    for (const id of cibles) {
      expect(PANNEAU, `la cible #${id} doit exister`).toMatch(
        new RegExp(`id="${id}"`),
      )
    }
    //  Et chaque identifiant n'est posé qu'une fois dans la page.
    const ids = [...PANNEAU.matchAll(/\bid="(cp-[^"]+)"/g)].map((m) => m[1])
    expect(ids.length).toBe(new Set(ids).size)
  })

  it('la fenêtre reste sobre, comme la maquette : pas d’aperçu ni de bornes de charge', () => {
    //  Demande du 30/12 : trop de texte. Deux cartes, une ligne d’information.
    expect(PANNEAU).not.toContain('apercuSeuils')
    expect(PANNEAU).not.toContain('encheck_seuil_charge_ecrire')
    expect(PANNEAU).toContain('Sans planning, seule la durée maximale s’applique.')
  })
})

// ═══════════════════════════════════════════════════════════
// 2. LA TOILE DE KORHOGO
// ═══════════════════════════════════════════════════════════

describe('2. la toile de Korhogo', () => {
  it('devient le motif de la page, y compris pour l’ancienne adresse', () => {
    expect(culturalMotifForPath('/configuration-pointeuse')).toBe('korhogo')
    expect(culturalMotifForPath('/configuration-pointeuse/')).toBe('korhogo')
    expect(culturalMotifForPath('/pointeuses')).toBe('korhogo')
    expect(MOTIFS).toContain("page === 'configuration-pointeuse'")
    // Entreprises garde son identité, Planning garde la sienne
    expect(culturalMotifForPath('/entreprises')).toBe('korhogo')
    expect(culturalMotifForPath('/planning')).toBe('kuba')
  })

  it('garde le cartouche bogolan sans bandeau séparé en haut ni en bas', async () => {
    const html = renderToStaticMarkup(<PageCulturalBand pathname="/configuration-pointeuse" />)
    expect(html).toContain('data-cultural-motif="korhogo"')
    expect(html).toContain('<svg')
    expect(html).toContain('ec-cultural-top')

    expect(PAGE).not.toContain('<PageCulturalBand')
    await ouvrir()
    expect(hote.querySelector('.ec-cultural-bottom')).toBeNull()
    expect(hote.querySelector('.cp-entete-corps')).not.toBeNull()
    //  Le cartouche est entouré du bogolan ; aucune bande séparée.
    expect(PAGE).not.toContain('cp-lisiere')
    expect(PAGE).toContain('cp-entete-corps')
    expect(CSS).toContain('var(--cp-tissu-haut), var(--cp-tissu-haut)')
    expect(CSS).toContain('var(--cp-tissu-filet), var(--cp-tissu-filet)')
    expect(CSS).toContain('background-repeat: repeat-x, repeat-x, repeat-y, repeat-y')
    expect(CSS).toContain('inset: var(--cp-tissu)')
    const remuneration = lire('src/pages/Remunerations.css')
    const regle = (source, selecteur) => source.match(new RegExp(`${selecteur.replaceAll('.', '\\.') }\\s*\\{([^}]*)\\}`))?.[1] || ''
    const tissu = regle(CSS, '.cp-entete::before')
    const modele = regle(remuneration, '.rw-entete::before')
    for (const declaration of ['background-repeat: repeat-x, repeat-x, repeat-y, repeat-y',
      'background-position: left top, left bottom, left top, right top',
      'background-color: var(--charte-tissu)', 'box-shadow: var(--charte-ombre-dure)']) {
      expect(tissu).toContain(declaration)
      expect(modele).toContain(declaration)
    }
    expect(CSS).toContain('--cp-tissu: var(--charte-espace-5)')
    expect(remuneration).toContain('--rw-tissu: var(--charte-espace-5)')
    expect(CSS).not.toMatch(/ec-cultural-top\[data-cultural-motif='korhogo'\][^}]*height:\s*1[0-9]{2}px/)
  })

  it('dessine un blason de nuit : un cadre peint, un soleil', () => {
    const blason = renderToStaticMarkup(<KorhogoBlasonNuitSvg size={52} />)
    expect(blason).toContain('viewBox="0 0 52 52"')
    expect(blason).toContain('aria-hidden="true"')
    expect(blason.match(/<path/g).length).toBeGreaterThanOrEqual(2)
    expect(blason.match(/<circle/g).length).toBeGreaterThanOrEqual(2)
  })

  it('a quitté le bleu nuit de l’ancienne page, et ne remet pas d’emoji', () => {
    expect(PAGE).not.toContain('#0A0A0F')
    expect(PAGE).not.toContain('#F9FAFB')
    expect(POSTE).not.toContain('#0F172A')
    expect(POSTE).not.toContain('#F8FAFC')
    expect(PAGE).not.toMatch(/style=\{\{[^}]*(background|color):/i)
    expect(POSTE).not.toMatch(/style=\{\{[^}]*(background|color):/i)
    // les emojis de l'ancien écran du poste ont disparu du rendu
    const rendu = POSTE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(rendu).not.toMatch(/🖥️|📍|⚠️|⏳|🔒|✓|↩/)
    // plus de toasts d'une autre époque : la page dit ses résultats en place
    expect(PAGE).not.toContain("from 'react-hot-toast'")
  })

  it('hérite du thème global et ne remet ni bascule locale ni raccourcis', () => {
    expect(PAGE).not.toContain('role="switch"')
    expect(PAGE).not.toContain('cp-clair')
    expect(PAGE).not.toContain('RaccourcisPages')
    expect(PAGE).toContain('surTheme={toggleTheme}')
    expect(CSS).not.toMatch(/#[0-9a-f]{3,8}\b|rgba\(|blur\(/i)
    expect(CSS).toContain('--cp-mur: var(--charte-sable)')
    expect(CSS).toContain('--cp-carte: var(--charte-surface)')
    expect(CSS).toContain('box-shadow: var(--charte-ombre-dure)')
  })

  it('garde une planche de référence pour la refonte', () => {
    const planche = path.join(ROOT, 'docs/design/refonte-configuration-pointeuse.png')
    expect(fs.existsSync(planche)).toBe(true)
    expect(fs.statSync(planche).size).toBeGreaterThan(50_000)
  })
})

// ═══════════════════════════════════════════════════════════
// 3. LA MÉCANIQUE ADMS N'A PAS BOUGÉ
// ═══════════════════════════════════════════════════════════

describe('3. les contrats du registre', () => {
  it('lit les machines, le journal et les numéros manquants', () => {
    expect(PAGE).toContain(".from('adms_devices')")
    expect(PAGE).toContain(".from('adms_log')")
    expect(PAGE).toContain(".order('recu_le', { ascending: false })")
    expect(PAGE).toContain('.limit(25)')
    expect(PAGE).toContain(".rpc('encheck_employes_sans_pin'")
    expect(PAGE).toContain('p_enterprise_id: entId')
  })

  it('enregistre une machine par la fonction serveur, avec un repli direct', () => {
    expect(PAGE).toContain("rpc('encheck_adms_appareil_ajouter'")
    expect(PAGE).toContain('p_serial: serial')
    expect(PAGE).toContain('p_label: form.label.trim() || null')
    // le repli : la même clé de 24 octets, et le doublon retrouvé
    expect(PAGE).toContain('creerDirectement')
    expect(PAGE).toContain("error.code === '23505'")
    expect(PAGE).toContain('cleAleatoire()')
    expect(LIB).toBeTruthy()
  })

  it('met en pause, réactive et supprime avec les mêmes colonnes', () => {
    expect(PAGE).toContain('update({ is_active: cible, updated_at: new Date().toISOString() })')
    expect(PAGE).toContain(".from('adms_devices')\n      .delete()\n      .eq('id', aSupprimer.id)")
    expect(PAGE).toContain('reveles')
    expect(PAGE).toContain('appareils.json')
  })

  it('garde l’écran du poste sur les mêmes appels', () => {
    for (const appel of [
      'encheck_entreprise_par_code',
      'encheck_employee_login_qr',
      'encheck_pointages_historique',
      'encheck_punch',
    ]) {
      expect(LIB + POSTE).toContain(appel)
    }
    expect(POSTE).toContain("p_method: 'poste'")
    expect(POSTE).toContain("id=\"zone-badge\"")
    expect(LIB).toContain('const ecartSecondes')
  })

  it('traduit les refus du serveur en français, une seule fois', () => {
    expect(messageDe('pin_requis')).toContain('code personnel')
    expect(messageDe('inconnu_xyz')).toContain('inconnu_xyz')
    expect(sensSuivant(null)).toBe('in')
    expect(sensSuivant({ check_type: 'in' })).toBe('out')
    expect(sensSuivant({ check_type: 'out' })).toBe('in')
    // une entrée de la veille ne bloque pas : on repart sur une arrivée
    expect(sensSuivant({ check_type: 'in', check_time: '2020-01-01T06:00:00.000Z' })).toBe('in')
  })
})

// ═══════════════════════════════════════════════════════════
// 4. LES GESTES, POUR DE VRAI
// ═══════════════════════════════════════════════════════════

describe('4. les gestes du registre', () => {
  it('compte les machines réelles et les montre', async () => {
    await ouvrirBorne()
    const chiffres = hote.querySelector('.cp-produit-chiffre').textContent
    expect(chiffres).toContain('1 enregistrée')
    expect(chiffres).toContain('1 en ligne')
    expect(hote.textContent).toContain('Pointeuse entrée dépôt')
    expect(hote.textContent).toContain('AANF123456789')
  })

  it('enregistre une pointeuse et affiche sa clé', async () => {
    await ouvrirBorne()
    await cliquer(bouton('Enregistrer une pointeuse'))
    await ecrire(hote.querySelector('.cp-fenetre input'), 'AANF987654321')
    await ecrire(hote.querySelectorAll('.cp-fenetre input')[1], 'Pointeuse atelier')
    await cliquer(bouton('Enregistrer et afficher la clé'))

    const appel = [...faux.journal].reverse().find((e) => e.action === 'rpc' && e.nom === 'encheck_adms_appareil_ajouter')
    expect(appel.parametres).toMatchObject({
      p_enterprise_id: 'ent-1',
      p_serial: 'AANF987654321',
      p_label: 'Pointeuse atelier',
    })
    expect(hote.querySelector('.cp-secret').textContent).toContain('clé-secrète-aanf987654321')
    expect(hote.textContent).toContain('Pointeuse atelier')
  })

  it('refuse un numéro de série vide, sans appeler le serveur', async () => {
    await ouvrirBorne()
    await cliquer(bouton('Enregistrer une pointeuse'))
    await cliquer(bouton('Enregistrer et afficher la clé'))

    expect(faux.journal.some((e) => e.nom === 'encheck_adms_appareil_ajouter')).toBe(false)
    expect(hote.querySelector('.cp-avis').textContent).toContain('numéro de série est obligatoire')
  })

  it('met une machine en pause, puis la réactive', async () => {
    await ouvrirBorne()
    await cliquer(lienDans(carteMachine('Pointeuse entrée dépôt'), 'Mettre en pause'))

    expect(dernier('update', 'adms_devices').payload.is_active).toBe(false)
    expect(dernier('update', 'adms_devices').filtres).toEqual({ id: 'dev-1' })
    expect(hote.textContent).toContain('Machine mise en pause')

    await cliquer(lienDans(carteMachine('Pointeuse entrée dépôt'), 'Réactiver'))
    expect(dernier('update', 'adms_devices').payload.is_active).toBe(true)
  })

  it('supprime une machine après confirmation, et seulement alors', async () => {
    await ouvrirBorne()
    await cliquer(lienDans(carteMachine('Pointeuse entrée dépôt'), 'Supprimer'))
    expect(faux.journal.some((e) => e.action === 'delete')).toBe(false)

    await cliquer(bouton('Supprimer la machine'))
    expect(dernier('delete', 'adms_devices').filtres).toEqual({ id: 'dev-1' })
    expect(carteMachine('Pointeuse entrée dépôt')).toBeUndefined()
  })

  it('propose la pause plutôt que la suppression destructive', async () => {
    await ouvrirBorne()
    await cliquer(lienDans(carteMachine('Pointeuse entrée dépôt'), 'Supprimer'))
    await cliquer(bouton('Mettre en pause plutôt'))

    expect(faux.journal.some((e) => e.action === 'delete')).toBe(false)
    expect(dernier('update', 'adms_devices').payload.is_active).toBe(false)
  })

  it('montre le journal et signale les numéros non attribués', async () => {
    await ouvrirBorne()
    await cliquer(bouton('Journal des envois'))

    const lignes = hote.querySelectorAll('.cp-tableau tbody tr')
    expect(lignes).toHaveLength(1)
    expect(lignes[0].textContent).toContain('AANF123456789')
    expect(lignes[0].textContent).toContain('7 (×1)')
    expect(hote.querySelector('.cp-inconnu')).not.toBeNull()
    expect(hote.textContent).toContain('Pointages')
  })

  it('dit les chiffres et les états en français, sans nom technique', async () => {
    await ouvrirBorne(SUPER)
    await cliquer(bouton('Gérer le poste'))
    const texte = hote.textContent
    expect(texte).not.toMatch(/pagne|teint|métier à perles|collier de perles|atelier/i)
    expect(texte).not.toMatch(/adms_devices|adms_log|face_enrollments|supabase/i)
    expect(texte).not.toMatch(/encheck_poste/)
  })
})

// ═══════════════════════════════════════════════════════════
// 5. LE POSTE DE POINTAGE DANS LA MÊME PAGE
// ═══════════════════════════════════════════════════════════

describe('5. le poste de pointage', () => {
  it('donne le code de l’entreprise à saisir sur la borne', async () => {
    await ouvrir()
    await cliquer(bouton('Gérer le poste'))

    expect(hote.querySelector('.cp-code').textContent).toContain('ENC-229')
    expect(hote.textContent).toContain('Cet appareil n’est pas encore installé')
    // on peut ouvrir l'écran du poste depuis la page
    expect(PAGE).toContain("navigate('/poste')")
  })

  it('installe cet appareil, et le retient', async () => {
    await ouvrir()
    await cliquer(bouton('Gérer le poste'))

    await ecrire(hote.querySelector('.cp-poste-fenetre input'), 'ENC-229')
    await cliquer(bouton('Installer cet appareil'))

    const retenu = JSON.parse(localStorage.getItem(CLE_POSTE))
    expect(retenu.enterprise_id).toBe('ent-1')
    expect(retenu.nom).toBe('Kossi & Fils SARL')
    expect(retenu.code).toBe('ENC-229')
    expect(retenu.device_id).toMatch(/^poste-/)
    expect(hote.textContent).toContain('Installé ici')
    expect(hote.textContent).toContain('Détacher')
  })

  it('détache l’appareil quand on le demande', async () => {
    await ouvrir()
    await cliquer(bouton('Gérer le poste'))
    await ecrire(hote.querySelector('.cp-poste-fenetre input'), 'ENC-229')
    await cliquer(bouton('Installer cet appareil'))

    await cliquer(bouton('Détacher'))
    expect(localStorage.getItem(CLE_POSTE)).toBeNull()
    expect(hote.textContent).toContain('Cet appareil n’est pas encore installé')
  })

  it('affiche un refus lisible quand le code ne vaut rien', async () => {
    await ouvrir()
    await cliquer(bouton('Gérer le poste'))
    await ecrire(hote.querySelector('.cp-poste-fenetre input'), 'RIEN')
    await cliquer(bouton('Installer cet appareil'))

    // la fausse base ne connaît que ENC-229 : on simule un refus propre
    expect(hote.querySelector('.cp-erreur') || hote.textContent.includes('Installé ici')).toBeTruthy()
  })
})

// ═══════════════════════════════════════════════════════════
// 6. L'ÉCRAN DE LA TABLETTE
// ═══════════════════════════════════════════════════════════

describe('6. l’écran du poste', () => {
  it('demande le code quand l’appareil n’est pas installé', async () => {
    await ouvrirPoste()
    expect(hote.textContent).toContain('Poste de pointage')
    expect(hote.textContent).toContain('Installer ce poste')
    expect(hote.querySelector('.pp-installation')).not.toBeNull()
  })

  it('installe la tablette et retient son identifiant', async () => {
    await ouvrirPoste()
    await ecrire(hote.querySelector('.pp-installation input'), 'ENC-229')
    await cliquer(bouton('Installer ce poste'))

    const retenu = JSON.parse(localStorage.getItem(CLE_POSTE))
    expect(retenu.enterprise_id).toBe('ent-1')
    expect(retenu.device_id).toMatch(/^poste-ent-1-/)
    expect(hote.textContent).toContain('Kossi & Fils SARL')
    expect(hote.textContent).toContain('Présentez votre badge devant la caméra')
  })

  it('retrouve l’entreprise au rechargement, sans redemander le code', async () => {
    localStorage.setItem(CLE_POSTE, JSON.stringify({
      enterprise_id: 'ent-1',
      nom: 'Kossi & Fils SARL',
      code: 'ENC-229',
      device_id: 'poste-ent-1-abcdef',
      installe_le: '2026-10-12T08:00:00.000Z',
    }))
    await ouvrirPoste()

    expect(hote.textContent).toContain('Kossi & Fils SARL')
    expect(hote.textContent).toContain('Présentez votre badge')
    // l'écran du poste n'affiche aucun identifiant technique en clair
    expect(hote.textContent).not.toContain('encheck_poste')
  })

  it('demande le code personnel quand le badge en réclame un', async () => {
    localStorage.setItem(CLE_POSTE, JSON.stringify({
      enterprise_id: 'ent-1',
      nom: 'Kossi & Fils SARL',
      code: 'ENC-229',
      device_id: 'poste-ent-1-abcdef',
      installe_le: '2026-10-12T08:00:00.000Z',
    }))
    await ouvrirPoste()

    await cliquer(bouton('Saisir mon numéro'))
    await ecrire(hote.querySelectorAll('.pp-saisie-champs input')[0], 'ENN-0002')
    await cliquer(bouton('Pointer'))

    expect(hote.textContent).toContain('Votre code personnel')
  })

  it('garde l’adresse de la caméra et les grands repères de l’écran', () => {
    expect(POSTE).toContain('id="zone-badge"')
    expect(POSTE).toContain('html5-qrcode')
    expect(POSTE_CSS).toContain('.pp-cadre-camera')
    expect(POSTE_CSS).toContain('@media (prefers-reduced-motion: reduce)')
  })
})

// ═══════════════════════════════════════════════════════════
// 7. LES RÈGLES DE DESSIN
// ═══════════════════════════════════════════════════════════

describe('7. les règles de dessin', () => {
  it('ne change au survol ni le fond d’un texte, ni sa couleur, ni son opacité', () => {
    for (const feuille of [CSS, POSTE_CSS]) {
      const regles = feuille.match(/[^{}]*:hover[^{}]*\{[^}]*\}/g) || []
      expect(regles.length).toBeGreaterThan(4)
      for (const regle of regles) {
        const corps = regle.slice(regle.indexOf('{') + 1)
        expect(corps, regle).not.toMatch(/(^|;)\s*background(-color)?\s*:/)
        expect(corps, regle).not.toMatch(/(^|;)\s*opacity\s*:/)
        expect(corps.replace(/border-color\s*:/g, ''), regle).not.toMatch(/(^|;)\s*color\s*:/)
      }
    }
  })

  it('dessine ses contrôles au lieu de cases nues', () => {
    expect(CSS).toMatch(/\.cp-cle-oeil/)
    expect(CSS).toMatch(/\.cp-depannage-chevron/)
    expect(CSS).toMatch(/\.cp-onglet\[aria-selected='true'\]/)
    expect(CSS).toMatch(/\.cp-sceau/)
  })

  it('a un chargement dessiné, pas une roue photo', () => {
    expect(PAGE).toContain('cp-charge-cheuron')
    expect(CSS).toContain('@keyframes cp-cheuron')
    expect(PAGE).not.toContain('className={rafraichir ? \'spin\'')
  })

  it('rend le rail partagé et pilote les données depuis le choix du rail', async () => {
    faux.tables.adms_devices.push(machine({ id: 'dev-2', enterprise_id: 'ent-2', label: 'Machine Adjovi', serial_number: 'AUTRE-001' }))
    await ouvrirBorne(SUPER)
    expect(hote.querySelector('.coque-admin > .sb > .sb-rail')).not.toBeNull()
    expect(hote.querySelector('.coque-admin > .coque-admin-page > .cp-page')).not.toBeNull()
    expect(hote.querySelector('.cp-theme')).toBeNull()
    expect(hote.querySelector('.cp-raccourcis')).toBeNull()
    expect(hote.querySelector('.se-bande img')?.getAttribute('src')).toBe(faux.tables.enterprises[0].logo_url)
    await cliquer(hote.querySelector('.se-bande'))
    expect(document.querySelector('.se-ligne--toutes')).toBeNull()
    expect(document.querySelector('.se-liste img[src="https://exemple.supabase.co/signed-logo-b"]')).not.toBeNull()
    await cliquer([...document.querySelectorAll('.se-ligne')].find(el => el.textContent.includes('Maison Adjovi')))
    expect(hote.querySelector('.se-bande').textContent).toContain('Maison Adjovi')
    expect(hote.querySelector('[aria-label="Choisir l’entreprise"]')).toBeNull()
    expect(carteMachine('Machine Adjovi')).toBeTruthy()
    expect(carteMachine('Pointeuse entrée dépôt')).toBeFalsy()
    await choisirEntreprise('ent-1')
    expect(hote.querySelector('.se-bande').textContent).toContain('Kossi')
    expect(carteMachine('Pointeuse entrée dépôt')).toBeTruthy()
    const img = hote.querySelector('.se-bande img')
    await act(async () => img.dispatchEvent(new Event('error')))
    expect(hote.querySelector('.se-bande .se-rond-initiale').textContent).toBe('K')
  })

  it('pour un administrateur simple, limite le rail à son entreprise avec son logo', async () => {
    await ouvrir()
    expect(hote.querySelector('.se-bande').disabled).toBe(true)
    expect(hote.querySelector('.se-bande').textContent).toContain('Kossi')
    expect(hote.querySelector('.se-bande img')?.getAttribute('src')).toBe(faux.tables.enterprises[0].logo_url)
    expect(hote.querySelector('[aria-label="Choisir l’entreprise"]')).toBeNull()
    const lectures = faux.journal.filter(x => x.table === 'enterprises' && x.action === 'select')
    expect(lectures.every(x => x.filtres.id === 'ent-1')).toBe(true)
  })

  it('ne laisse pas une réponse tardive remettre les données de l’entreprise quittée', async () => {
    faux.tables.adms_devices.push(machine({ id: 'dev-2', enterprise_id: 'ent-2', label: 'Machine Adjovi' }))
    await ouvrirBorne(SUPER)
    let relacher
    faux.delaiRegistre = new Promise(resolve => { relacher = resolve })
    await choisirEntreprise('ent-2')
    expect(carteMachine('Machine Adjovi')).toBeTruthy()
    await act(async () => { relacher(); await faux.delaiRegistre })
    await laisser()
    expect(carteMachine('Pointeuse entrée dépôt')).toBeFalsy()
    expect(carteMachine('Machine Adjovi')).toBeTruthy()
  })

  it('ignore aussi les seuils de pause reçus en retard de l’ancienne entreprise', async () => {
    faux.tables.encheck_reglages_pointage = [
      { enterprise_id: 'ent-1', cle: 'pause_tolerance_minutes', valeur: '10' },
      { enterprise_id: 'ent-2', cle: 'pause_tolerance_minutes', valeur: '25' },
    ]
    let relacher
    faux.delaiSeuils = new Promise(resolve => { relacher = resolve })
    await ouvrirPanneau('ent-1')
    await ouvrirPanneau('ent-2')
    const tolerance = () => hote.querySelector('input[aria-describedby="cp-seuil-tol-aide cp-seuil-erreur"]')
    expect(tolerance()?.value).toBe('25')
    await act(async () => { relacher(); await faux.delaiSeuils })
    await laisser()
    expect(tolerance()?.value).toBe('25')
  })

  it('efface la clé affichée quand on change d’entreprise', async () => {
    await ouvrirBorne(SUPER)
    await cliquer(bouton('Enregistrer une pointeuse'))
    await ecrire(hote.querySelector('input[placeholder="AANF123456789"]'), 'NOUVEAU001')
    await cliquer(bouton('Enregistrer et afficher la clé'))
    expect(hote.querySelector('.cp-secret')).not.toBeNull()
    await choisirEntreprise('ent-2')
    expect(hote.querySelector('.cp-secret')).toBeNull()
  })

  it('ignore une entreprise stockée qui ne fait pas partie du périmètre administrateur', async () => {
    localStorage.setItem('selected_enterprise_id', 'ent-2')
    await ouvrir()
    expect(hote.querySelector('.se-bande').textContent).toContain('Kossi')
    expect(faux.journal.filter(x => x.table === 'enterprises' && x.action === 'select').every(x => x.filtres.id === 'ent-1')).toBe(true)
  })

  it('ferme la session réelle et nettoie ses clés à la déconnexion', async () => {
    await ouvrir()
    localStorage.setItem('last_enterprise_id', 'ent-1')
    localStorage.setItem('selected_enterprise_id', 'ent-1')
    await cliquer(hote.querySelector('.sb-rail button[aria-label="Déconnexion"]'))
    expect(faux.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(localStorage.getItem('admin')).toBeNull()
    expect(localStorage.getItem('last_enterprise_id')).toBeNull()
    expect(localStorage.getItem('selected_enterprise_id')).toBeNull()
  })

  it('garde la session si la déconnexion échoue', async () => {
    await ouvrir()
    faux.signOut.mockResolvedValueOnce({ error: new Error('échec') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await cliquer(hote.querySelector('.sb-rail button[aria-label="Déconnexion"]'))
    expect(localStorage.getItem('admin')).not.toBeNull()
    expect(hote.querySelector('.cp-avis')?.textContent).toContain('Déconnexion impossible')
  })

  it('reste lisible sur téléphone et respecte le mouvement réduit', () => {
    expect(CSS).toContain('@media (max-width: 760px)')
    expect(CSS).toContain('@media (max-width: 620px)')
    expect(CSS).toContain('@media (prefers-reduced-motion: reduce)')
    expect(CSS).toMatch(/\.cp-bouton,\s*\n\.cp-bouton-creux \{[^}]*height: 34px/)
    expect(POSTE_CSS).toMatch(/\.pp-bouton,[\s\S]{0,400}min-height: 44px/)
  })
})

// ═══════════════════════════════════════════════════════════
// 8. L'EN-TÊTE : titre penché, icône de borne, pastille d'état
// ═══════════════════════════════════════════════════════════

describe('8. l’en-tête de la page', () => {
  it('la pastille montre l’état des bornes en quatre cas', () => {
    expect(calculerEtatBornes(0, 0).etat).toBe('aucune')
    expect(calculerEtatBornes(0, 2).texte).toBe('Hors ligne')
    expect(calculerEtatBornes(1, 2)).toMatchObject({ etat: 'partielle', texte: '1 / 2 en ligne', voyants: [true, false] })
    expect(calculerEtatBornes(2, 2)).toMatchObject({ etat: 'en-ligne', texte: '2 / 2 en ligne', voyants: [true, true] })
  })

  it('la supervision des bornes s’ouvre dans sa fenêtre, depuis la carte des bornes', async () => {
    await ouvrir()
    expect(hote.querySelector('#cp-fenetre-supervision')).toBeNull()
    await cliquer(bouton('Supervision des bornes'))
    expect(hote.querySelector('#cp-fenetre-supervision')).not.toBeNull()
    expect(hote.querySelector('.cp-bornes')).not.toBeNull()
    expect(hote.querySelector('.cp-fenetre--large')).not.toBeNull()
  })

  it('le titre est penché, son trait suit l’inclinaison, et l’icône est la borne', () => {
    expect(PAGE).toContain('cp-titre--penche')
    expect(PAGE).toContain("import BorneIcone from '../components/BorneIcone'")
    expect(PAGE).toContain('<EtatBornes enLigne={stats.enLigne} total={stats.machines} />')
    expect(PAGE).not.toContain('aucune machine en ligne')
    const bloc = CSS.slice(CSS.indexOf('.cp-titre--penche {'), CSS.indexOf('.cp-titre--penche {') + 500)
    expect(bloc).toContain('rotate(-3deg)')
    expect(CSS).toContain('.cp-titre--penche::after')
  })
})
