import { useEffect, useMemo, useState } from 'react'
import { Balance } from './MarqueurDroit'
import { Horloge } from './MarqueurCalcul'
import ModaleDureePeriode from './ModaleDureePeriode'
import ControleReposHebdomadaire from './ControleReposHebdomadaire'
import { chargerDureeTravailPeriode } from '../services/chargerDureeTravailPeriode'
import { supabase } from '../lib/supabase'
import './AlertesDureeEntree.css'

const dateDansFuseau = (timezone = 'UTC') => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const lire = type => parts.find(part => part.type === type)?.value
  return `${lire('year')}-${lire('month')}-${lire('day')}`
}
const cleFermee = (userId, page) => `alerte-duree-fermee:${userId || 'utilisateur'}:${page}`

/** Alertes de durée calculées uniquement sur des pointages exhaustifs et vérifiables. */
export default function AlertesDureeEntree({ employes = [], entreprise, entrepriseId, active = true, userId, page, afficherReposHebdomadaire = true }) {
  const [durees, setDurees] = useState(null)
  const [ouverte, setOuverte] = useState(null)
  const [erreur, setErreur] = useState(false)
  const date = dateDansFuseau(entreprise?.timezone)
  const lundi = (() => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) })()

  useEffect(() => {
    let actif = true
    if (!active || entreprise?.module_heures_supplementaires !== true || employes.length === 0) {
      setDurees(null)
      return () => { actif = false }
    }
    const enrichis = employes.map(emp => ({ ...emp, enterprise_id: emp.enterprise_id || entrepriseId, enterprises: { ...entreprise, country_code: entreprise.country_code || null, timezone: entreprise.timezone || 'UTC' } }))
    chargerDureeTravailPeriode({ supabase, employes: enrichis, date, entrepriseId })
      .then(resultat => { if (actif) { setDurees(resultat); setErreur(false) } })
      .catch(() => { if (actif) { setDurees(null); setErreur(true) } })
    return () => { actif = false }
  }, [active, entreprise, entrepriseId, employes, date])

  const alertes = useMemo(() => employes.flatMap(employee => {
    const dureePeriode = durees?.[employee.id]
    if (!dureePeriode?.complet) return []
    const jour = dureePeriode.jours?.find(row => row.date === date)
    const semaine = dureePeriode.semaines?.find(row => row.lundi === lundi)
    const reposHebdomadaire = dureePeriode.reposHebdomadaire?.find(row => row.lundi === lundi)
    return [
      ...(jour?.depassementPlafondSecondes > 0 || jour?.approchePlafond ? [{ type: 'jour', date }] : []),
      ...(semaine?.depassementPlafondSecondes > 0 || semaine?.approchePlafond ? [{ type: 'semaine', lundi }] : []),
      ...(dureePeriode.depassementContingentHeures > 0 ? [{ type: 'annee', annee: date.slice(0, 4) }] : []),
    ].map(periode => ({ employee, dureePeriode, periode, reposHebdomadaire }))
  }), [employes, durees, date, lundi])

  const alertesRepos = useMemo(() => employes.flatMap(employee => {
    const dureePeriode = durees?.[employee.id]
    if (!dureePeriode?.complet) return []
    const periode = dureePeriode.reposHebdomadaire?.find(row => row.lundi === lundi)
    const reposQuotidien = dureePeriode.reposQuotidien
    return periode?.alerte || reposQuotidien?.alerte ? [{ employee, periode, reposQuotidien }] : []
  }), [employes, durees, lundi])

  useEffect(() => {
    if (!alertes.length || !page) return
    try {
      if (localStorage.getItem(cleFermee(userId, page)) !== '1') setOuverte(alertes[0])
    } catch { setOuverte(alertes[0]) }
  }, [alertes, page, userId])

  const fermer = () => {
    try { localStorage.setItem(cleFermee(userId, page), '1') } catch { /* session sans stockage persistant */ }
    setOuverte(null)
  }
  const ouvrir = (alerte, vue) => setOuverte({ ...alerte, vue })
  return <>
    {alertes.map((alerte) => <span className="alerte-duree-actions" key={`${alerte.employee.id}:${alerte.periode.type}:${alerte.periode.date || alerte.periode.lundi || alerte.periode.annee}`}>
      <button type="button" title="Calcul de durée" aria-label={`Calcul de durée — ${alerte.employee.first_name || ''} ${alerte.employee.last_name || ''}`} onClick={() => ouvrir(alerte, 'calcul')}><Horloge taille={16} /></button>
      <button type="button" title="Règle juridique" aria-label={`Règle juridique — ${alerte.employee.first_name || ''} ${alerte.employee.last_name || ''}`} onClick={() => ouvrir(alerte, 'droit')}><Balance taille={16} /></button>
    </span>)}
    {afficherReposHebdomadaire && alertesRepos.map(({ employee, periode, reposQuotidien }) => <span className="alerte-duree-actions" key={`repos:${employee.id}:${periode?.lundi || reposQuotidien?.ecart?.vers || date}`}>
      <ControleReposHebdomadaire employe={employee} periode={periode} reposQuotidien={reposQuotidien} entreprise={entreprise} entrepriseId={entrepriseId} />
    </span>)}
    {erreur && active && <span className="alerte-duree-indisponible" role="status"><Horloge taille={15} /> Durées non vérifiables</span>}
    {ouverte && <ModaleDureePeriode pointage={{ employee: { ...ouverte.employee, enterprises: entreprise }, dureePeriode: ouverte.dureePeriode }} periode={ouverte.periode} vue={ouverte.vue || 'calcul'} surFermer={fermer} />}
  </>
}
