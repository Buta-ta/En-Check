// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import AdminAccounts from '../../pages/AdminAccounts'
import MyAdminAccount from '../../pages/MyAdminAccount'
import {
  filterAdminAccounts,
  currentAdminAccount,
  accountRpc,
} from '../adminAccounts'
const mock = vi.hoisted(() => ({
  role: 'super_admin',
  rpc: vi.fn(),
  user: vi.fn(),
  from: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: mock.user,
      mfa: { listFactors: async () => ({ data: { totp: [] } }) },
    },
    from: mock.from,
    rpc: mock.rpc,
  },
}))
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: vi.fn() }),
}))
/*  ⚠️ 09/12 (nuit du 08) : CE TEST MONTE LA VRAIE BARRE LATÉRALE, et celle-ci
    lit le contexte `EntrepriseActive`. En local la suite passait (26/26), sur le
    runner de la CI elle tombait sur « useEntrepriseActive doit être utilisé dans
    un EntrepriseActiveProvider » — une différence de montage entre Node 20 et
    Node 22, pas une différence de code. Un test ne dépend pas du hasard de
    l'ordre des modules : on fournit le contexte ici, explicitement. Le fournisseur
    est un simple passe-plat : ce que la barre en lit n'est pas le sujet de cette
    suite. */
vi.mock('../../contexts/EntrepriseActiveContext', async () => {
  const React = await import('react')
  return {
    useEntrepriseActive: () => ({
      entreprises: [],
      entrepriseActive: null,
      setEntrepriseActive: vi.fn(),
      chargement: false,
    }),
    EntrepriseActiveProvider: ({ children }) => React.createElement(React.Fragment, null, children),
  }
})
const admin = {
  id: 'super',
  user_id: 'auth-super',
  role: 'super_admin',
  first_name: 'Sara',
  last_name: 'Test',
  email: 'sara@example.test',
  is_active: true,
}
const member = {
  id: 'member',
  role: 'admin',
  first_name: 'Aïcha',
  last_name: 'Test',
  email: 'aicha@example.test',
  enterprise_id: 'ent',
  is_active: false,
}
let root, host
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.role = 'super_admin'
  mock.rpc.mockReset()
  mock.user.mockReset()
  mock.user.mockResolvedValue({ data: { user: { id: 'auth-super' } } })
  mock.from.mockImplementation((table) => {
    const q = {
      select: vi.fn(() => q),
      eq: vi.fn(() => q),
      order: vi.fn(() => q),
      limit: vi.fn(async () => ({
        data:
          table === 'admins'
            ? [admin, member]
            : table === 'enterprises'
              ? [{ id: 'ent', name: 'Horizon' }]
              : [],
      })),
      single: vi.fn(async () => ({ data: { ...admin, role: mock.role } })),
    }
    return q
  })
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
})
async function mount() {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <AdminAccounts />
      </MemoryRouter>,
    ),
  )
}
it('uses authenticated server identity instead of a localStorage role', async () => {
  localStorage.setItem(
    'admin',
    JSON.stringify({ ...admin, role: 'super_admin' }),
  )
  mock.user.mockResolvedValue({
    data: { user: null },
    error: { message: 'expired' },
  })
  await expect(currentAdminAccount()).rejects.toThrow('reconnecter')
  localStorage.removeItem('admin')
})
it('does not load the administrator directory for an ordinary admin', async () => {
  mock.role = 'admin'
  await mount()
  expect(host.textContent).toContain('réservé au superadministrateur')
  expect(host.querySelector('.aa-row')).toBeNull()
  expect(
    mock.from.mock.calls.filter(([table]) => table === 'enterprises'),
  ).toHaveLength(0)
})
it('renders actual counts, both active and inactive accounts and opens the selected profile', async () => {
  await mount()
  expect(host.querySelectorAll('.aa-row')).toHaveLength(2)
  // Les trois cartes : comptes actifs, comptes actifs SANS accès de
  // connexion, entreprises couvertes. `member` est inactif et n'a pas de
  // `user_id` : il ne doit donc PAS compter comme un accès manquant, sinon
  // la carte signale un problème qui n'en est pas un.
  expect(
    [...host.querySelectorAll('.aa-metrics strong')].map((e) => e.textContent),
  ).toEqual(['1', '0', '1'])
  // cliquer une ligne remplit le panneau permanent, à droite
  await act(async () => host.querySelectorAll('.aa-row')[1].click())
  expect(host.querySelector('.aa-panneau').textContent).toContain('Aïcha Test')
  // la fiche complète s'ouvre depuis la tuile de la ligne
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Aïcha Test"]').click(),
  )
  expect(host.querySelector('#aa-fiche-titre').textContent).toBe('Aïcha Test')
  expect(host.textContent).not.toContain('2 invitations')
  const close = host.querySelector('[aria-label="Fermer la fiche"]')
  await act(async () => close.click())
  expect(host.querySelector('.aa-fiche').open).toBe(false)
})
it('utilise la coque partagée et le motif autour du titre, sans raccourcis ni thème en tête', async () => {
  await mount()
  expect(host.querySelector('.coque-admin > .sb .sb-rail')).not.toBeNull()
  expect(host.querySelector('.aa-cadre .aa-heading')).not.toBeNull()
  expect(host.querySelector('.aa-cadre-motif').getAttribute('aria-hidden')).toBe('true')
  expect(host.querySelector('.aa-register .ec-cultural-band')).toBeNull()
  expect(host.querySelector('.aa-register .aa-raccourcis')).toBeNull()
  expect(host.querySelector('.aa-heading .aa-bascule')).toBeNull()
  expect(host.querySelector('.sb-rail button[aria-label="Passer en mode sombre"]')).not.toBeNull()
})
it('change le contexte partagé sans modifier les filtres du répertoire', async () => {
  localStorage.setItem('admin', JSON.stringify(admin))
  const original = mock.from.getMockImplementation()
  mock.from.mockImplementation((table) => {
    if (table !== 'enterprises') return original(table)
    const q = { select: () => q, order: () => q, limit: async () => ({ data: [
      { id: 'ent', name: 'Horizon' }, { id: 'ent2', name: 'Seconde' },
    ] }) }
    return q
  })
  await mount()
  await act(async () => host.querySelector('.se-bande').click())
  await act(async () => [...document.querySelectorAll('.se-ligne')].find((e) => e.textContent.includes('Seconde')).click())
  expect(JSON.parse(localStorage.getItem('admin')).selectedEnterprise.id).toBe('ent2')
  expect(localStorage.getItem('last_enterprise_id_super')).toBe('ent2')
  expect(host.querySelectorAll('.aa-row')).toHaveLength(2)
  await act(async () => host.querySelector('.se-bande').click())
  await act(async () => document.querySelector('.se-ligne--toutes').click())
  expect(JSON.parse(localStorage.getItem('admin')).selectedEnterprise).toBeNull()
  expect(localStorage.getItem('last_enterprise_id_super')).toBeNull()
})
it('déconnecte depuis le rail', async () => {
  localStorage.setItem('admin', JSON.stringify(admin))
  await mount()
  await act(async () => host.querySelector('.sb-rail button[aria-label="Déconnexion"]').click())
  expect(localStorage.getItem('admin')).toBeNull()
})

it('filters without silently dropping inactive accounts', () => {
  expect(
    filterAdminAccounts([admin, member], 'aïcha', 'ent', 'inactive'),
  ).toEqual([member])
  expect(filterAdminAccounts([admin, member], '', '', '')).toHaveLength(2)
  expect(filterAdminAccounts([admin, member], '', 'ent', 'active')).toEqual([])
})
it('clearly reports missing server migration, without insecure fallback', async () => {
  mock.rpc.mockResolvedValue({ error: { code: 'PGRST202' } })
  await expect(accountRpc('encheck_account_profile', {})).rejects.toThrow(
    'migration sécurisée',
  )
})
it('protects both management routes and exposes the personal account to all admins', () => {
  const source = readFileSync('src/App.jsx', 'utf8')
  expect(source).toContain(
    'path="/admins" element={<AdminRoute requireSuperAdmin>',
  )
  expect(source).toContain(
    'path="/admins/gestion-existante" element={<AdminRoute requireSuperAdmin>',
  )
  expect(source).toContain(".eq('user_id', session.user.id)")
  // « Mon compte » a quitté la barre latérale : c'est « Administrateurs »
  // qui y mène désormais. La route et l'écran restent en place.
  expect(
    readFileSync('src/components/DashboardExperience.jsx', 'utf8'),
  ).not.toContain("'/mon-compte'")
  expect(source).toContain('path="/mon-compte"')
  expect(readFileSync('src/pages/AdminAccounts.jsx', 'utf8')).toContain('to="/mon-compte"')
})

it('provides an own-account form without editable permissions or email', async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <MyAdminAccount />
      </MemoryRouter>,
    ),
  )
  expect(host.textContent).toContain('Mon profil')
  expect(
    [...host.querySelectorAll('input')].find(
      (input) => input.value === admin.email,
    ).readOnly,
  ).toBe(true)
  expect(host.querySelector('select')).toBeNull()
  mock.rpc.mockResolvedValue({ data: null, error: null })
  await act(async () =>
    host
      .querySelector('form')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  )
  expect(mock.rpc).toHaveBeenCalledWith('encheck_account_profile', {
    p_first_name: admin.first_name,
    p_last_name: admin.last_name,
    p_photo_url: null,
  })
  expect(host.textContent).toContain('Votre profil a été enregistré')
})
it('preserves the form and shows a server refusal instead of claiming a profile save', async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <MyAdminAccount />
      </MemoryRouter>,
    ),
  )
  mock.rpc.mockResolvedValue({ error: { code: 'PGRST202' } })
  await act(async () =>
    host
      .querySelector('form')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  )
  expect(host.textContent).toContain('migration sécurisée')
  expect(host.textContent).not.toContain('Votre profil a été enregistré')
})
async function openPasswordForm() {
  await mount()
  await act(async () => host.querySelectorAll('.aa-row')[1].click())
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Aïcha Test"]').click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((button) => button.textContent === 'Sécurité')
      .click(),
  )
  mock.rpc.mockClear()
}
async function fillPasswordForm(
  password = 'Secure-Example-123!',
  confirmation = password,
) {
  const details = host.querySelector('.aa-password-section')
  if (!details.open)
    await act(async () => details.querySelector('summary').click())
  const form = host.querySelector('.aa-password-form')
  const fields = form.querySelectorAll('input[type="password"]')
  await act(async () => {
    for (const [field, value] of [
      [fields[0], password],
      [fields[1], confirmation],
    ]) {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const reason = form.querySelector('textarea')
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    ).set.call(reason, 'Support demandé par le titulaire')
    reason.dispatchEvent(new Event('input', { bubbles: true }))
    form.querySelector('[type="checkbox"]').click()
  })
  return form
}
it('rejects mismatched credentials before any reset request', async () => {
  await openPasswordForm()
  const form = await fillPasswordForm(
    'Secure-Example-123!',
    'Different-Example-123!',
  )
  await act(async () =>
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    ),
  )
  expect(mock.rpc).not.toHaveBeenCalled()
  expect(host.querySelector('.aa-notice').textContent).toContain('identiques')
})
it('targets only the selected account, locks duplicate requests and clears secrets after success', async () => {
  await openPasswordForm()
  let release
  mock.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  const form = await fillPasswordForm()
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  expect(mock.rpc).toHaveBeenCalledTimes(1)
  expect(mock.rpc).toHaveBeenCalledWith('encheck_account_password', {
    p_admin_id: 'member',
    p_password: 'Secure-Example-123!',
    p_reason: 'Support demandé par le titulaire',
  })
  await act(async () => release({ error: null }))
  expect(
    [...form.querySelectorAll('input[type="password"]')].every(
      (input) => input.value === '',
    ),
  ).toBe(true)
  expect(host.querySelector('.aa-notice').textContent).toContain(
    'intervention enregistrée',
  )
})
it('does not echo service errors containing credentials and clears secrets on failure and navigation', async () => {
  await openPasswordForm()
  mock.rpc.mockResolvedValue({
    error: { message: 'Server detail Secure-Example-123!' },
  })
  let form = await fillPasswordForm()
  await act(async () =>
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    ),
  )
  expect(host.querySelector('.aa-notice').textContent).toContain(
    'Modification non confirmée',
  )
  expect(host.textContent).not.toContain('Server detail')
  expect(
    [...form.querySelectorAll('input[type="password"]')].every(
      (input) => input.value === '',
    ),
  ).toBe(true)
  await fillPasswordForm()
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((button) => button.textContent === 'Profil')
      .click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((button) => button.textContent === 'Sécurité')
      .click(),
  )
  form = host.querySelector('.aa-password-form')
  expect(
    [...form.querySelectorAll('input[type="password"]')].every(
      (input) => input.value === '',
    ),
  ).toBe(true)
})
it('renders the register without a duplicate sidebar and exposes the real journal', async () => {
  await mount()
  expect(host.querySelector('.aa-rail')).toBeNull()
  expect(host.querySelector('h1').textContent).toContain('Administrateurs')
  await act(async () =>
    [...host.querySelectorAll('button')]
      .find((b) => b.textContent === 'Journal')
      .click(),
  )
  expect(host.textContent).toContain('Le journal des interventions')
  expect(host.textContent).toContain('Aucune intervention enregistrée')
  expect(mock.from).toHaveBeenCalledWith('admin_account_events')
})
it('keeps sensitive actions collapsed until requested and uses the selected band in the drawer', async () => {
  await openPasswordForm()
  expect(host.querySelector('.aa-danger-section').open).toBe(false)
  expect(host.querySelector('.aa-password-section').open).toBe(false)
  // le panneau est permanent : il vit dans la page, pas dans un dialogue
  expect(host.querySelector('.aa-panneau')).not.toBeNull()
  expect(host.querySelector('dialog .aa-panneau')).toBeNull()
  expect(host.querySelector('[data-cultural-motif="abomey"]')).not.toBeNull()
  // et la fiche, elle, s'ouvre par-dessus
  expect(host.querySelector('.aa-fiche')).not.toBeNull()
  // Identité propre à la page : l'appliqué d'Abomey, en SVG maison.
  // Avant, /admins empruntait l'image du bogolan de la Paie — une bande
  // de 46 px qui n'était pas la sienne.
  const css = readFileSync('src/components/PageCulturalBand.css', 'utf8')
  expect(css).toContain(".ec-cultural-top[data-cultural-motif='abomey']")
  const band = readFileSync('src/components/PageCulturalBand.jsx', 'utf8')
  expect(band).toContain("motif === 'abomey' && <AbomeyFriseSvg/>")
})
it('reports an unavailable journal without pretending it is empty and allows retry', async () => {
  await mount()
  const original = mock.from.getMockImplementation()
  mock.from.mockImplementation((table) => {
    if (table !== 'admin_account_events') return original(table)
    const q = {
      select: () => q,
      order: () => q,
      limit: async () => ({ error: { message: 'missing migration' } }),
    }
    return q
  })
  await act(async () =>
    [...host.querySelectorAll('button')]
      .find((b) => b.textContent === 'Journal')
      .click(),
  )
  expect(
    host.querySelector('.aa-journal [role="alert"]').textContent,
  ).toContain('Journal indisponible')
  expect(host.querySelector('.aa-journal').textContent).not.toContain(
    'Aucune intervention enregistrée',
  )
  mock.from.mockImplementation(original)
  await act(async () =>
    [...host.querySelectorAll('.aa-journal button')]
      .find((b) => b.textContent === 'Réessayer')
      .click(),
  )
  expect(host.querySelector('.aa-journal').textContent).toContain(
    'Aucune intervention enregistrée',
  )
})

it('targets the opened profile even when the side panel selects another account', async () => {
  await mount()
  await act(async () => host.querySelectorAll('.aa-row')[0].click())
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Aïcha Test"]').click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((b) => b.textContent === 'Sécurité')
      .click(),
  )
  mock.rpc.mockResolvedValue({ error: null })
  const form = await fillPasswordForm()
  await act(async () =>
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    ),
  )
  expect(mock.rpc).toHaveBeenCalledWith(
    'encheck_account_password',
    expect.objectContaining({ p_admin_id: 'member' }),
  )
  expect(host.querySelector('.aa-panneau').textContent).toContain('Sara Test')
})
it('updates the opened account status with no side-panel selection and refreshes the profile', async () => {
  await mount()
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Aïcha Test"]').click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((b) => b.textContent === 'Sécurité')
      .click(),
  )
  mock.rpc.mockResolvedValue({ error: null })
  const form = host.querySelector('.aa-danger-section form')
  await act(async () =>
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    ),
  )
  expect(mock.rpc).toHaveBeenCalledWith(
    'encheck_account_status',
    expect.objectContaining({ p_admin_id: 'member', p_active: true }),
  )
  expect(host.querySelector('.aa-fiche-actions .aa-etat').textContent).toBe(
    'Actif',
  )
  expect(form.querySelector('button').textContent).toBe('Désactiver ce compte')
  expect(host.querySelector('.aa-panneau').textContent).toContain('Sara Test')
})
it('loads individual history for the open profile, not the panel selection', async () => {
  await mount()
  const original = mock.from.getMockImplementation(),
    eq = vi.fn()
  mock.from.mockImplementation((table) => {
    if (table !== 'admin_account_events') return original(table)
    const q = {
      select: () => q,
      eq: (...args) => {
        eq(...args)
        return q
      },
      order: () => q,
      limit: async () => ({
        data: [
          {
            id: 1,
            action: 'profile_updated',
            reason: 'Historique du bon compte',
            created_at: '2026-10-25',
          },
        ],
      }),
    }
    return q
  })
  await act(async () => host.querySelectorAll('.aa-row')[0].click())
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Aïcha Test"]').click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((b) => b.textContent === 'Historique')
      .click(),
  )
  expect(eq).toHaveBeenCalledWith('target_id', 'member')
  expect(host.querySelector('.aa-fiche').textContent).toContain(
    'Historique du bon compte',
  )
})
it('keeps a sensitive operation on screen until completion and clears secrets on close', async () => {
  await openPasswordForm()
  const form = await fillPasswordForm()
  let release
  mock.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  await act(async () =>
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    ),
  )
  await act(async () =>
    host.querySelector('[aria-label="Fermer la fiche"]').click(),
  )
  expect(host.querySelector('.aa-fiche').open).toBe(true)
  await act(async () => release({ error: null }))
  await fillPasswordForm()
  await act(async () =>
    host.querySelector('[aria-label="Fermer la fiche"]').click(),
  )
  expect(host.querySelector('.aa-fiche').open).toBe(false)
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Aïcha Test"]').click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((b) => b.textContent === 'Sécurité')
      .click(),
  )
  expect(
    [...host.querySelectorAll('input[type=password]')].every((i) => !i.value),
  ).toBe(true)
})
it('filters by additional active enterprise assignments', () => {
  const row = {
    ...member,
    admin_entreprises: [
      { enterprise_id: 'second', is_active: true },
      { enterprise_id: 'third', is_active: false },
    ],
  }
  expect(filterAdminAccounts([row], '', 'second', '')).toEqual([row])
  expect(filterAdminAccounts([row], '', 'third', '')).toEqual([])
})
it('never exposes a replacement form for oneself even when another account is selected', async () => {
  await mount()
  await act(async () => host.querySelectorAll('.aa-row')[1].click())
  await act(async () =>
    host.querySelector('[aria-label="Ouvrir la fiche de Sara Test"]').click(),
  )
  await act(async () =>
    [...host.querySelectorAll('.aa-fiche-onglets button')]
      .find((b) => b.textContent === 'Sécurité')
      .click(),
  )
  expect(host.querySelector('.aa-password-form')).toBeNull()
  const form = host.querySelector('.aa-danger-section form')
  expect(form.querySelector('button').disabled).toBe(true)
  mock.rpc.mockClear()
  await act(async () =>
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    ),
  )
  expect(mock.rpc).not.toHaveBeenCalled()
})

it('affiche les préférences personnelles chargées et leur contrôle de notification', async () => {
  mock.rpc.mockResolvedValue({ data: { phone: '', job_title: '', home_path: '/dashboard', email_notifications: true }, error: null })
  await act(async () => root.render(<MemoryRouter><MyAdminAccount /></MemoryRouter>))
  const tab = [...host.querySelectorAll('[role="tab"]')].find((element) => element.textContent.includes('Mes préférences'))
  await act(async () => tab.click())
  expect(host.textContent).toContain('Informations complémentaires')
  expect(host.textContent).toContain('Recevoir les alertes e-mail existantes')
  expect(host.querySelector('.aa-preferences input[type="checkbox"]').checked).toBe(true)
})

it('affiche le rail partagé sur Mon compte sans raccourcis ni bascule dans la barre supérieure', async () => {
  await act(async () => root.render(<MemoryRouter><MyAdminAccount /></MemoryRouter>))
  expect(host.querySelector('.coque-admin > .sb .sb-rail')).not.toBeNull()
  expect(host.querySelector('.aa-compte .aa-raccourcis')).toBeNull()
  expect(host.querySelector('.aa-compte-barre [role="switch"]')).toBeNull()
  expect(host.querySelector('.sb-rail button[aria-label="Passer en mode sombre"]')).not.toBeNull()
  expect(host.querySelector('.aa-compte-bande')).not.toBeNull()
  expect(host.querySelectorAll('.aa-compte-onglets [role="tab"]')).toHaveLength(3)
})

it('présente aussi le rail aux administrateurs ordinaires', async () => {
  mock.role = 'admin'
  await act(async () => root.render(<MemoryRouter><MyAdminAccount /></MemoryRouter>))
  expect(host.querySelector('.coque-admin > .sb .sb-rail')).not.toBeNull()
  expect(host.querySelector('.aa-compte-retour').getAttribute('href')).toBe('/dashboard')
  expect(host.querySelector('.sb').textContent).not.toContain('En-Check interne')
})
