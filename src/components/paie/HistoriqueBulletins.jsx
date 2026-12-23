import { useEffect, useState } from 'react'
import './HistoriqueBulletins.css'

// Lecture uniquement : les valeurs présentées proviennent du bulletin enregistré,
// et ne sont jamais mélangées à l'aperçu recalculé de la période.
export default function HistoriqueBulletins({ client, selection, employees, onClose }) {
  const [lecture, setLecture] = useState({ etat: 'chargement', fiches: [] })
  const [choisi, setChoisi] = useState(null)
  const { enterpriseId, debut, fin, currency } = selection
  useEffect(() => {
    let actif = true
    setLecture({ etat: 'chargement', fiches: [] })
    setChoisi(null)
    const lire = async () => {
      try {
        let requete = client.from('employee_payslips').select('*').eq('enterprise_id', enterpriseId)
          .eq('period_start', debut).eq('period_end', fin).or('is_deleted.is.null,is_deleted.eq.false')
        requete = currency ? requete.eq('currency', currency) : requete.is('currency', null)
        const { data, error } = await requete
        if (error) throw error
        if (actif) setLecture({ etat: 'lu', fiches: data || [] })
      } catch {
        if (actif) setLecture({ etat: 'erreur', fiches: [] })
      }
    }
    lire()
    return () => { actif = false }
  }, [client, enterpriseId, debut, fin, currency])
  const nom = fiche => {
    const employe = employees.find(e => e.id === fiche.employee_id)
    return employe ? [employe.first_name, employe.last_name].filter(Boolean).join(' ') : 'Salarié non disponible'
  }
  const montant = (valeur, devise) => valeur === null || valeur === undefined ? 'Non renseigné' : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(valeur)} ${devise || '(devise inconnue)'}`
  return <section className="ph-historique" aria-label="Bulletins enregistrés">
    <header><div><h2>Bulletins enregistrés</h2><p>Du {debut} au {fin} · Consultation en lecture seule, sans recalcul.</p></div><button type="button" onClick={onClose}>Fermer</button></header>
    {lecture.etat === 'chargement' && <p role="status">Chargement des bulletins…</p>}
    {lecture.etat === 'erreur' && <p role="alert">Impossible de charger les bulletins de cette période. Réessayez depuis l’historique.</p>}
    {lecture.etat === 'lu' && !lecture.fiches.length && <p>Aucun bulletin accessible pour cette période et cette devise.</p>}
    {lecture.etat === 'lu' && lecture.fiches.length > 0 && <div className="ph-liste">{lecture.fiches.map(f => <button type="button" key={f.id} onClick={() => setChoisi(f)} aria-pressed={choisi?.id === f.id}><strong>{nom(f)}</strong><span>{f.slip_number || 'Référence non renseignée'} · {f.is_rectification ? 'Rectification' : 'Bulletin'} · {f.status || 'Statut non renseigné'}</span></button>)}</div>}
    {choisi && <article className="ph-detail"><h3>{nom(choisi)} — {choisi.slip_number || 'Bulletin enregistré'}</h3><p>Valeurs enregistrées · {choisi.is_rectification ? 'Rectification' : 'Bulletin'} · {choisi.status || 'Statut non renseigné'}</p><dl>{[['Salaire brut', choisi.gross_salary], ['Cotisations salariales', choisi.employee_contributions], ['Impôt', choisi.income_tax], ['Total des gains', choisi.total_earnings], ['Total des retenues', choisi.total_deductions], ['Net à payer', choisi.net_salary]].map(([libelle, valeur]) => <div key={libelle}><dt>{libelle}</dt><dd>{montant(valeur, choisi.currency)}</dd></div>)}</dl>{[['Gains', choisi.details?.earnings], ['Retenues', choisi.details?.deductions]].map(([titre, lignes]) => Array.isArray(lignes) && lignes.length > 0 && <div key={titre}><h4>{titre} enregistrés</h4><ul>{lignes.map((ligne, index) => <li key={index}>{ligne.label || ligne.code || 'Ligne sans libellé'} : {montant(ligne.amount, choisi.currency)}</li>)}</ul></div>)}<p>Seules les informations conservées dans le bulletin sont affichées. Aucun document n’est modifié.</p></article>}
  </section>
}
