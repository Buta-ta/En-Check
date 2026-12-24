import EmployeeProfilePhoto from './EmployeeProfilePhoto'
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, FileSpreadsheet, Layers, Search, Users } from 'lucide-react'

// Ces indicateurs décrivent uniquement les données visibles : ils ne certifient
// ni le périmètre de paie, ni une déclaration officielle.
export default function DeclarationSocialeTableau({ donnees, diagnostic, controle, peutValider, ouvrirModale, ouvrirSalarie }) {
  const [recherche, setRecherche] = useState('')
  const [filtre, setFiltre] = useState('tous')
  const lignes = useMemo(() => {
    const prets = new Set([...(controle?.groupes?.mois || []), ...(controle?.groupes?.heure || [])].map(l => l.id))
    const diagnostics = new Map((diagnostic?.lignes || []).map(l => [l.employeeId, l]))
    return (donnees?.salaries || []).map(salarie => {
      const bulletins = (donnees.bulletins || []).filter(b => b.employee_id === salarie.id && b.is_deleted !== true)
      const horsPeriode = (salarie.hire_date && salarie.hire_date > donnees.periode.fin) ||
        (salarie.date_depart_effectif && salarie.date_depart_effectif < donnees.periode.debut)
      if (horsPeriode && !bulletins.length) return null
      return { salarie, bulletins, diagnostic: diagnostics.get(salarie.id), prepare: prets.has(salarie.id) }
    }).filter(Boolean)
  }, [donnees, diagnostic, controle])
  const preparees = lignes.filter(l => l.prepare).length
  const aVerifier = lignes.length - preparees
  const filtres = lignes.filter(l => {
    const nom = [l.salarie.first_name, l.salarie.last_name, l.salarie.matricule].filter(Boolean).join(' ').toLocaleLowerCase('fr')
    return nom.includes(recherche.trim().toLocaleLowerCase('fr')) && (filtre === 'tous' || (filtre === 'a-verifier' ? !l.prepare : l.prepare))
  })
  const messages = diagnostic?.anomalies?.length || 0

  return <div className="decl-tableau-bord">
    <section className="decl-etat" aria-label="État du brouillon">
      <span className="decl-etat-icone"><AlertTriangle size={20} aria-hidden="true" /></span>
      <div><strong>Brouillon à vérifier</strong><p>Les informations visibles doivent être contrôlées avant toute utilisation.</p></div>
      <button type="button" className="decl-btn" onClick={() => ouvrirModale("verifications")}>Voir les vérifications <ArrowRight size={15} aria-hidden="true" /></button>
    </section>

    <div className="decl-indicateurs" aria-label="Synthèse des données visibles">
      <article><span className="decl-icone"><Users size={20} /></span><div><span>Salariés à examiner</span><strong>{lignes.length}</strong><small>D'après les fiches visibles</small></div></article>
      <article><span className="decl-icone"><FileSpreadsheet size={20} /></span><div><span>Bulletins lus</span><strong>{donnees.bulletins.length}</strong><small>Pour la période sélectionnée</small></div></article>
      <article><span className="decl-icone"><ClipboardCheck size={20} /></span><div><span>Lignes préparées</span><strong>{preparees}</strong><small>À contrôler avant utilisation</small></div></article>
      <article><span className="decl-icone"><AlertTriangle size={20} /></span><div><span>Messages de contrôle</span><strong>{messages}</strong><small>Voir le diagnostic</small></div></article>
    </div>

    <nav className="decl-parcours" aria-label="Étapes de préparation">
      <a href="#decl-salaries"><span>1</span><div><strong>Salariés et bulletins</strong><small>Examiner les données visibles</small></div></a>
      <button type="button" onClick={() => ouvrirModale("verifications")}><span>2</span><div><strong>Vérifications</strong><small>Vérifier et confirmer les sources</small></div></button>
      <button type="button" onClick={() => ouvrirModale("generer")}><span>3</span><div><strong>Brouillons CNSS</strong><small>Préparer les listes à contrôler</small></div></button>
    </nav>

    <div className="decl-vue-principale">
      <section id="decl-salaries" className="decl-carte decl-salaries" aria-labelledby="decl-salaries-titre">
        <div className="decl-tableau-entete"><div><h2 id="decl-salaries-titre">Salariés à examiner</h2><p>Contrôlez les bulletins et les informations de la période.</p></div>
          <div className="decl-tableau-filtres"><label className="decl-recherche"><Search size={16} aria-hidden="true" /><span className="decl-sr-only">Rechercher un salarié</span><input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Rechercher un salarié" /></label>
            <label><span className="decl-sr-only">Filtrer les salariés</span><select value={filtre} onChange={e => setFiltre(e.target.value)}><option value="tous">Tous les salariés</option><option value="a-verifier">À vérifier</option><option value="prepares">Lignes préparées</option></select></label>
          </div>
        </div>
        <div className="decl-salaries-scroll"><table className="decl-table decl-liste"><thead><tr><th>Salarié</th><th>Bulletin</th><th>Information</th><th>État</th><th>Action</th></tr></thead>
          <tbody>{filtres.map(({ salarie, bulletins, diagnostic: ligne, prepare }) => <tr key={salarie.id}>
            <td><div className="decl-identite"><EmployeeProfilePhoto employee={salarie} className="decl-avatar" /><div><strong>{[salarie.first_name, salarie.last_name].filter(Boolean).join(' ') || 'Nom non renseigné'}</strong><small>{salarie.matricule || 'Matricule non renseigné'}</small></div></div></td>
            <td>{bulletins.length === 0 ? 'Aucun bulletin visible' : bulletins.length === 1 ? (bulletins[0].slip_number || '1 bulletin visible') : ligne?.bulletinId && bulletins.some(b => b.id === ligne.bulletinId && b.is_rectification) ? <>{bulletins.find(b => b.id === ligne.bulletinId)?.slip_number || 'Bulletin'}<small>Rectification confirmée · {bulletins.length} bulletins visibles</small></> : `${bulletins.length} bulletins visibles`}</td>
            <td>{prepare ? `${ligne?.type === 'monthly' ? 'Jours' : 'Heures'} confirmés : ${ligne?.quantiteConfirmee?.valeur ?? '—'}` : 'Données à vérifier'}</td>
            <td><button type="button" className={`decl-statut ${prepare ? 'decl-statut-prepare' : 'decl-statut-verifier'}`} onClick={() => ouvrirSalarie(salarie)}>{prepare ? 'Préparé pour contrôle' : 'À vérifier'}</button></td>
            <td><button type="button" className="decl-lien-action" onClick={() => ouvrirSalarie(salarie)}>{prepare ? 'Contrôler' : 'Vérifier'} <ArrowRight size={13} aria-hidden="true" /></button></td>
          </tr>)}</tbody></table></div>
        {!filtres.length && <p className="decl-vide-table">Aucun salarié ne correspond à cette recherche.</p>}
        <p className="decl-tableau-pied">{lignes.length} salarié(s) à examiner · {aVerifier} à vérifier · {preparees} ligne(s) préparée(s)</p>
      </section>
      <aside className="decl-aide-colonne">
        <section className="decl-carte"><span className="decl-icone"><Layers size={20} /></span><h2>Bulletins partiels</h2><p>Les périodes distinctes peuvent être regroupées après confirmation de l'employeur.</p>{peutValider && <button type="button" className="decl-btn" onClick={() => ouvrirModale('regroupements')}>Voir le regroupement <ArrowRight size={14} aria-hidden="true" /></button>}</section>
        <section className="decl-carte decl-rappel"><span className="decl-icone"><CheckCircle2 size={20} /></span><h2>Brouillon non déposé</h2><p>Ces listes sont provisoires. Vérifiez le périmètre et les montants avant toute utilisation.</p>{peutValider && <button type="button" className="decl-btn" onClick={() => ouvrirModale('generer')}>Voir les brouillons <ArrowRight size={14} aria-hidden="true" /></button>}</section>
      </aside>
    </div>
    <p className="decl-lecture-limite">Les données affichées dépendent de vos droits d'accès et ne garantissent pas l'exhaustivité des salariés ou bulletins.</p>
  </div>
}
