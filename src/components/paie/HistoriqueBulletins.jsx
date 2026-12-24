import { useEffect, useState } from 'react'
import './HistoriqueBulletins.css'
import { stylesBulletins } from '../../styles/paieThemeBulletins'
import { palettePaie } from '../../styles/paieTheme'

// Lecture uniquement : les valeurs présentées proviennent du bulletin enregistré,
// et ne sont jamais mélangées à l'aperçu recalculé de la période.
export default function HistoriqueBulletins({ client, selection, employees, onClose, S = stylesBulletins(false), P = palettePaie(false) }) {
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
  const date = valeur => valeur ? new Date(`${valeur}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : 'Non renseignée'
  const statut = valeur => ({ sent: 'Envoyée', draft: 'Brouillon', paid: 'Payée' })[valeur] || valeur || 'Statut non renseigné'
  const profil = choisi?.details?.profile
  const base = profil?.salary_type === 'monthly' ? profil.base_salary : profil?.salary_type === 'hourly' ? profil.hourly_rate : profil?.salary_type === 'daily' ? profil.daily_rate : null
  const lignes = [['Gains', choisi?.details?.earnings], ['Retenues', choisi?.details?.deductions]]
  return <section className="ph-historique" aria-label="Bulletins enregistrés">
    <header><div><h2>Bulletins enregistrés</h2><p>Du {date(debut)} au {date(fin)} · Consultation en lecture seule, sans recalcul.</p></div><button type="button" onClick={onClose}>Fermer</button></header>
    {lecture.etat === 'chargement' && <p role="status">Chargement des bulletins…</p>}
    {lecture.etat === 'erreur' && <p role="alert">Impossible de charger les bulletins de cette période. Réessayez depuis l’historique.</p>}
    {lecture.etat === 'lu' && !lecture.fiches.length && <p>Aucun bulletin accessible pour cette période et cette devise.</p>}
    {lecture.etat === 'lu' && lecture.fiches.length > 0 && <div className="ph-liste">{lecture.fiches.map(f => <button type="button" key={f.id} onClick={() => setChoisi(f)} aria-pressed={choisi?.id === f.id}><strong>{nom(f)}</strong><span>{f.slip_number || 'Référence non renseignée'} · {f.is_rectification ? 'Rectification' : 'Bulletin'} · {statut(f.status)}</span></button>)}</div>}
    {choisi && <article className="pw-calculated-card ph-bulletin" style={S.previewCard} aria-label="Bulletin enregistré en lecture seule">
      <div style={S.previewHeader}>
        <div><div style={S.previewName}>{nom(choisi)} <span className="ph-etat">{choisi.is_rectification ? 'Rectification' : 'Bulletin'} · {statut(choisi.status)}</span></div>
          <div style={S.previewSub}>{choisi.slip_number || 'Référence non renseignée'} · Période : {date(choisi.period_start)} – {date(choisi.period_end)} · Lecture seule</div></div>
        <div style={S.previewNet}><small className="pw-net-caption">Net à verser</small>{montant(choisi.net_salary, choisi.currency)}</div>
      </div>
      <div style={S.previewGrid}>
        {[["Base / Taux", base], ['Total gains', choisi.total_earnings], ['Salaire brut', choisi.gross_salary], ['Total retenues', choisi.total_deductions], ['Coût employeur', choisi.employer_cost]].map(([libelle, valeur]) => <div key={libelle} style={S.previewMini}><span style={S.previewMiniLabel}>{libelle}</span><span style={S.previewMiniValue}>{montant(valeur, choisi.currency)}</span></div>)}
      </div>
      {lignes.map(([titre, elements]) => Array.isArray(elements) && elements.length > 0 && <div key={titre} style={S.earningsDetail}><p style={S.detailTitle}>{titre} ({elements.length})</p><div style={S.detailGrid}>{elements.map((ligne, index) => <div key={index} style={S.detailLine}><span style={{ color: P.texteDoux, fontSize: 11 }}>{ligne.label || ligne.code || 'Ligne sans libellé'}</span><span style={{ color: P.vert, fontSize: 11, fontWeight: 700 }}>{montant(ligne.amount, choisi.currency)}</span></div>)}</div></div>)}
      <div className="ph-details-fiscaux"><h4>Fiscalité &amp; cotisations</h4><div style={S.previewGrid}>{[['Cotisations salariales', choisi.employee_contributions], ['Impôt', choisi.income_tax], ['Cotisations patronales', choisi.employer_contributions]].map(([libelle, valeur]) => <div key={libelle} style={S.previewMini}><span style={S.previewMiniLabel}>{libelle}</span><span style={S.previewMiniValue}>{montant(valeur, choisi.currency)}</span></div>)}</div></div>
      <p>Valeurs enregistrées, sans recalcul. Les informations absentes ne sont pas reconstituées.</p>
    </article>}
  </section>
}
