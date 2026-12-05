import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { LogOut, Menu, Moon, Sun, User, X } from 'lucide-react'
import { useTheme } from '../../contexts/ThemeContext'
import EnCheckBrandMark from '../EnCheckBrandMark'
import './EmployeeDashboardLayout.css'

// Coque partagée par les pages employé harmonisées.
export default function EmployeeDashboardLayout({ employee, items, onLogout, children }) {
  const [ouvert, setOuvert] = useState(false)
  const { darkMode, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const nom = `${employee.first_name || ''} ${employee.last_name || ''}`.trim() || 'Employé'
  return (
    <div className="ed-coque">
      <div className="ed-mobile-barre">
        <button className="ed-mobile-bouton" type="button" onClick={() => setOuvert(true)} aria-label="Ouvrir la navigation" aria-expanded={ouvert}><Menu size={20} /></button>
        <strong>Espace employé</strong>
      </div>
      {ouvert && <button className="ed-voile" type="button" aria-label="Fermer la navigation" onClick={() => setOuvert(false)} />}
      <aside className={`ed-navigation${ouvert ? ' est-ouverte' : ''}`} aria-label="Navigation de l’espace employé">
        <div className="ed-marque">
          <EnCheckBrandMark className="ed-marque-signe" size={64} />
          <div><strong>En-Check</strong><span>Espace employé</span></div>
          <button className="ed-fermer" type="button" aria-label="Fermer la navigation" onClick={() => setOuvert(false)}><X size={20} /></button>
        </div>
        <div className="ed-entreprise">
          {employee.enterprise?.logo_url && <img className="ed-entreprise-logo" src={employee.enterprise.logo_url} alt="" />}
          <div className="ed-entreprise-identite">
            <span>Mon entreprise</span>
            <strong>{employee.enterprise?.name || 'Mon espace'}</strong>
          </div>
        </div>
        <p className="ed-nav-titre">Navigation</p>
        <nav className="ed-nav">
          {items.map(({ path, icon: Icone, label }) => (
            <button key={path} type="button" className={`ed-nav-lien${pathname === path ? ' est-actif' : ''}`} aria-current={pathname === path ? 'page' : undefined} onClick={() => { setOuvert(false); navigate(path) }}>
              <Icone size={18} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="ed-pied">
          <div className="ed-profil">
            <span className="ed-avatar">{employee.photo_url ? <img src={employee.photo_url} alt="" /> : <User size={19} aria-hidden="true" />}</span>
            <span><strong>{nom}</strong><small>{employee.position || employee.matricule || 'Employé'}</small></span>
          </div>
          <button type="button" className="ed-pied-action" onClick={toggleTheme} aria-label={darkMode ? 'Passer en mode clair' : 'Passer en mode sombre'}>{darkMode ? <Sun size={17} /> : <Moon size={17} />} {darkMode ? 'Mode clair' : 'Mode sombre'}</button>
          <button type="button" className="ed-pied-action" onClick={onLogout}><LogOut size={17} /> Déconnexion</button>
        </div>
      </aside>
      <main className="ed-contenu">{children}</main>
    </div>
  )
}
