// src/services/__tests__/renommageSuitDansLaPage.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🖥️ CE QUI EST RENDU, PAS SEULEMENT CE QUI EST CALCULÉ
//
// La demande du 15/12 porte sur l'ÉCRAN : renommer l'onglet doit changer le
// mot dans la page, pas seulement dans la barre.
//
// On rend donc les composants pour de vrai :
//   · la fiche employé, dans ses quatre états (création, modification,
//     pied de page, étiquettes d'accessibilité) ;
//   · avec un mot renommé, et sans.
//
// ⚠️ Ce que ce fichier ne peut pas prouver : le rendu complet de la page
// Employés (elle lit la base au montage). Les libellés qu'elle affiche sont
// testés dans `vocabulaireEmploye.test.js` ; la fiche, elle, se rend ici.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

//  La fiche importe la base et le routeur ; aucun des deux n'est sollicité
//  par le rendu statique, mais ils doivent exister pour l'import.
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('react-router-dom', () => ({
  useNavigate: () => () => {},
  Link: ({ children }) => children,
}))
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: true }),
}))

const { default: FicheEmployeModal } = await import('../../components/FicheEmployeModal')

const rendre = (props) =>
  renderToStaticMarkup(
    <FicheEmployeModal
      employee={null}
      mode="create"
      onClose={() => {}}
      onSaved={() => {}}
      {...props}
    />,
  )

const texte = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('Fiche employé — sans renommage, rien ne change', () => {
  it('garde « Nouvel employé » et « Enregistrer l’employé »', () => {
    const t = texte(rendre({}))
    expect(t).toContain('Nouvel employé')
    expect(t).toContain('Enregistrer l’employé')
    expect(t).not.toContain('Personne')
  })

  it('accepte explicitement `vocabulaire={null}`', () => {
    expect(texte(rendre({ vocabulaire: null }))).toContain('Nouvel employé')
  })
})

describe('Fiche employé — avec renommage', () => {
  it('ne dit plus « employé » nulle part', () => {
    const t = texte(rendre({ vocabulaire: { mot: 'Collaborateurs' } }))
    expect(t.toLowerCase()).not.toContain('employé')
  })

  it('dit « Nouvelle personne » et « Enregistrer »', () => {
    const t = texte(rendre({ vocabulaire: { mot: 'Collaborateurs' } }))
    expect(t).toContain('Nouvelle personne')
    expect(t).toContain('Enregistrer')
  })

  it('n’accorde JAMAIS le mot au masculin (« Nouvel équipe »)', () => {
    //  Le cas qui casse une substitution naïve : « Équipe » est féminin.
    const t = texte(rendre({ vocabulaire: { mot: 'Équipe' } }))
    expect(t).not.toMatch(/Nouvel\s+Équipe/i)
    expect(t).not.toMatch(/nouvel\s+équipe/i)
    expect(t).toContain('Nouvelle personne')
  })

  it('modification d’une fiche existante : l’étiquette ne dit plus « employé »', () => {
    const html = rendre({
      employee: { id: 'e1', first_name: 'Awa', last_name: 'Test' },
      mode: 'edit',
      vocabulaire: { mot: 'Collaborateurs' },
    })
    expect(html.toLowerCase()).not.toContain('fiche employé')
    expect(html.toLowerCase()).not.toContain('fermer la fiche employé')
    expect(html.toLowerCase()).not.toContain("l'employé")
  })

  it('garde le poste et place l’accès à l’organigramme près de la fermeture', () => {
    const html = rendre({
      employee: { id: 'e1', first_name: 'Awa', last_name: 'Test' },
      mode: 'edit',
      onOpenOrganigramme: () => {},
    })
    expect(html).toContain('Poste / Fonction')
    expect(html).toContain('aria-label="Ouvrir l’organigramme"')
    expect(html).toContain('fiche-v2-header-actions')
    expect(html).not.toContain('Les rattachements se règlent dans l’organigramme')
    expect(html).not.toContain('Configurer l’organigramme')
    expect(html).not.toContain('Responsable direct')
    expect(html).not.toContain('Responsabilités complémentaires')
  })
})


describe('le titre de la fiche reprend le nom configuré', () => {
  it.each(['Collaborateurs', 'Équipe', 'Techniciens'])('nomme le modal avec %s', (mot) => {
    const html = rendre({ employee: { id: 'e1', first_name: 'Awa', last_name: 'Test' }, mode: 'edit', vocabulaire: { mot } })
    expect(texte(html)).toContain(`Fiche ${mot} · Awa Test`)
    expect(html).toContain(`aria-label="Fiche ${mot} · Awa Test"`)
  })
})
