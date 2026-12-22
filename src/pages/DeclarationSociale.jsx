// ═══════════════════════════════════════════════════════════════════════════
//  📄 LA DÉCLARATION SOCIALE — l'imprimé de la caisse, construit par la fiche
//
//  DÉCISION DU FONDATEUR (round 152) :
//    « En Check doit gérer cette déclaration sur imprimé de la caisse »
//
//  ⚠️ CET ÉCRAN NE CONNAÎT AUCUN PAYS.
//
//    Il ne sait pas qu'il y a 5 colonnes d'en-tête et 13 de lignes, ni que la
//    colonne G porte des jours au mois et des heures à l'heure. Il demande à
//    `gabaritPourPays(code)` ce que le pays a déclaré, et il le rend.
//
//    Conséquence directe, et c'est le but : le jour où le Congo déclarera sa
//    forme, cet écran fonctionnera SANS MODIFICATION. S'il ne le peut pas
//    encore, il le dira avec le motif du pays — pas avec un message générique.
//
//  ⚠️ CE QUE L'ÉCRAN REFUSE DE FAIRE
//
//    · Il n'exporte pas un fichier que la caisse rejetterait : `deposable`
//      faux ⇒ le bouton est là mais il DIT pourquoi il n'exportera rien.
//    · Il ne remplit pas une cellule manquante par zéro. Un zéro déclaré est
//      une fausse déclaration ; une cellule vide est un manque nommé.
//    · Il n'affirme pas un taux « légal ». Il affiche l'écart et, quand aucun
//      décret n'a été lu, il le qualifie d'INDICATIF.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  FileSpreadsheet, Download, AlertTriangle, Info, Check, X,
  Building2, Landmark, Scale, ShieldQuestion, RefreshCw,
} from 'lucide-react'

import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useTheme } from '../contexts/ThemeContext'
import { supabase } from '../lib/supabase'

import {
  gabaritPourPays,
  construireDeclarationPays,
  declarationVersCsv,
  motifExport,
  ecartTauxPays,
  referencesDeclaration,
  variantesDeclaration,
  dimensionsDeclarationPays,
} from '../lib/declarationSociale'

//  Les sources, par pays — le module générique remplace l'ancien
//  `sourcesLegalesBenin`. Le pays est un ARGUMENT, plus un nom de fichier.
import { source, autoriteDe, etatSources } from '../lib/sourcesLegales'

import './DeclarationSociale.css'

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

/** Les deux bornes d'un mois, en AAAA-MM-JJ. */
function bornesDuMois(annee, mois) {
  const p = (n) => String(n).padStart(2, '0')
  const dernier = new Date(annee, mois, 0).getDate()
  return {
    debut: `${annee}-${p(mois)}-01`,
    fin: `${annee}-${p(mois)}-${p(dernier)}`,
  }
}

export default function DeclarationSociale() {
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()

  // ── L'administration et les entreprises accessibles ──
  const [context, setContext] = useState(null)
  const [erreurChargement, setErreurChargement] = useState(null)
  const [entrepriseId, setEntrepriseId] = useState(null)

  // ── La période et la variante ──
  const maintenant = new Date()
  const [annee, setAnnee] = useState(maintenant.getFullYear())
  const [mois, setMois] = useState(maintenant.getMonth() + 1)
  const [variante, setVariante] = useState(null)

  // ── Les données de la déclaration ──
  const [chargement, setChargement] = useState(false)
  const [donnees, setDonnees] = useState(null)
  const [declaration, setDeclaration] = useState(null)
  const [ecart, setEcart] = useState(null)

  const entreprise = context?.enterprises.find(e => e.id === entrepriseId) || null
  const codePays = entreprise?.country_code || null

  // ── 1. Charger l'administration et les entreprises ──
  useEffect(() => {
    let annule = false
    ;(async () => {
      try {
        const admin = JSON.parse(localStorage.getItem('admin') || 'null')
        if (!admin) { navigate('/login'); return }

        const { data, error } = await supabase
          .from('enterprises')
          //  ⚠️ `cnss_employer_number` est demandé ici et pas ailleurs : c'est
          //     lui qui remplit la colonne A. S'il manque, la déclaration est
          //     bloquée AVANT l'export, avec le nom de la colonne.
          .select('id, name, country_code, currency, logo_url, cnss_employer_number')
          .eq('is_active', true)
          .order('name')
        if (error) throw error

        const autorisees = new Set([admin.enterprise_id, ...(admin.entreprises || []).map(e => e.id)])
        const liste = admin.role === 'super_admin' ? data : data.filter(e => autorisees.has(e.id))
        if (!liste.length) throw new Error('Aucune entreprise accessible.')

        if (annule) return
        setContext({ admin, enterprises: liste })

        const preferee = admin.selectedEnterprise?.id || admin.enterprise_id
        setEntrepriseId(courant =>
          liste.some(e => e.id === courant)
            ? courant
            : liste.find(e => e.id === preferee)?.id || liste[0].id)
      } catch (err) {
        if (!annule) setErreurChargement(err.message || 'Chargement impossible.')
      }
    })()
    return () => { annule = true }
  }, [navigate])

  // ── 2. Le pays change ⇒ la variante doit être redéclarée ──
  const variantes = useMemo(
    () => (codePays ? variantesDeclaration(codePays) : []),
    [codePays],
  )
  useEffect(() => {
    //  ⚠️ On ne garde PAS la variante de l'ancien pays. Deux pays peuvent avoir
    //     des variantes de même nom qui ne veulent pas dire la même chose.
    setVariante(variantes[0]?.cle || null)
  }, [variantes])

  // ── 3. Lire les données de la période ──
  const charger = useCallback(async () => {
    if (!entrepriseId || !codePays) return
    setChargement(true)
    setDonnees(null)
    setDeclaration(null)
    setEcart(null)
    try {
      const { debut, fin } = bornesDuMois(annee, mois)

      const { data: bulletins, error: errB } = await supabase
        .from('employee_payslips')
        .select('id, employee_id, gross_salary, base_salary, net_salary, worked_days, worked_hours, bonuses_total, period_start, period_end, currency')
        .eq('enterprise_id', entrepriseId)
        .gte('period_start', debut)
        .lte('period_end', fin)
        .or('is_deleted.is.null,is_deleted.eq.false')
      if (errB) throw errB

      const { data: salaries, error: errS } = await supabase
        .from('employees')
        .select('id, first_name, last_name, matricule, cnps_number, hire_date, contract_end_date, is_active')
        .eq('enterprise_id', entrepriseId)
      if (errS) throw errS

      const { data: cotisations, error: errC } = await supabase
        .from('cnss_contributions')
        .select('rate_employee, rate_employer, is_active')
        .eq('enterprise_id', entrepriseId)
        .or('is_deleted.is.null,is_deleted.eq.false')
        .limit(50)
      //  ⚠️ Une table de cotisations absente n'empêche PAS de construire la
      //     déclaration : elle empêche seulement le contrôle d'écart. On ne
      //     transforme pas un contrôle facultatif en panne bloquante.
      if (errC && errC.code !== '42P01') throw errC

      setDonnees({
        employeur: {
          cnss_employer_number: entreprise?.cnss_employer_number || null,
          nom: entreprise?.name || null,
          devise: entreprise?.currency || null,
        },
        periode: { mois, annee, debut, fin },
        salaries: salaries || [],
        bulletins: bulletins || [],
        cotisations: cotisations || [],
        variante,
      })
    } catch (err) {
      toast.error(err.message || 'Lecture impossible.')
    } finally {
      setChargement(false)
    }
  }, [entrepriseId, codePays, annee, mois, variante, entreprise])

  useEffect(() => { charger() }, [charger])

  // ── 4. Construire — le moteur, pas l'écran ──
  useEffect(() => {
    if (!codePays || !donnees) { setDeclaration(null); return }
    setDeclaration(construireDeclarationPays(codePays, donnees))
    setEcart(ecartTauxPays(codePays, donnees.cotisations))
  }, [codePays, donnees])

  // ── 5. Les références et le gabarit, pour dire ce qu'on regarde ──
  const references = useMemo(
    () => (codePays ? referencesDeclaration(codePays) : []),
    [codePays],
  )
  const gabarit = useMemo(
    () => (codePays ? gabaritPourPays(codePays) : null),
    [codePays],
  )
  const dimensions = useMemo(
    () => (codePays ? dimensionsDeclarationPays(codePays) : null),
    [codePays],
  )
  const etatDesSources = useMemo(
    () => (codePays ? etatSources(codePays) : null),
    [codePays],
  )

  // ── 6. L'export ──
  const exporter = () => {
    if (!declaration?.ok) return
    if (!declaration.deposable) {
      //  ⚠️ Le bouton reste actif, mais il REFUSE. Un bouton grisé n'explique
      //     rien ; un bouton qui dit « je n'exporterai pas, voilà pourquoi »
      //     corrige la situation.
      toast.error(`Export refusé. ${motifExport(declaration) || ''}`)
      return
    }
    const csv = declarationVersCsv(declaration)
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `declaration-${codePays}-${annee}-${String(mois).padStart(2, '0')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Fichier exporté.')
  }

  // ── Rendu ──
  const sectionsNav = context
    ? sectionsNavAdmin({
        admin: context.admin,
        moduleActif: (champ) => context.admin.role === 'super_admin' || Boolean(entreprise?.[champ]),
      })
    : []

  return (
    <CoqueAdmin
      sidebar={context ? (
        <SidebarUnique
          admin={context.admin}
          sections={sectionsNav}
          nomAdmin={[context.admin?.first_name, context.admin?.last_name].filter(Boolean).join(' ')}
          initialeAdmin={(context.admin?.first_name || 'A').charAt(0).toUpperCase()}
          darkMode={darkMode}
          surTheme={toggleTheme}
          surDeconnexion={() => {
            localStorage.removeItem('admin')
            localStorage.removeItem('last_enterprise_id')
            navigate('/login')
          }}
          entreprises={context.enterprises}
          entrepriseActive={entreprise}
          surEntreprise={(e) => {
            const id = typeof e === 'string' ? e : e?.id || null
            if (id && id !== entrepriseId) setEntrepriseId(id)
          }}
        />
      ) : null}
    >
      <main className="decl-page">
        <header className="decl-entete">
          <div>
            <h1><FileSpreadsheet size={22} /> Déclaration sociale</h1>
            <p className="decl-sous-titre">
              {entreprise
                ? `${entreprise.name} — ${codePays || 'pays non renseigné'}`
                : 'Chargement…'}
            </p>
          </div>
          <div className="decl-actions">
            <button type="button" className="decl-btn" onClick={charger} disabled={chargement}>
              <RefreshCw size={15} className={chargement ? 'decl-tourne' : ''} /> Relire
            </button>
            <button
              type="button"
              className="decl-btn decl-btn-primaire"
              onClick={exporter}
              disabled={!declaration?.ok}
            >
              <Download size={15} /> Exporter
            </button>
          </div>
        </header>

        {erreurChargement && (
          <div className="decl-bandeau decl-bandeau-rouge">
            <AlertTriangle size={16} /> {erreurChargement}
          </div>
        )}

        {codePays === 'BJ' && (
          <section className="decl-carte" aria-label="Déclaration DGI–CNSS à venir">
            <h2><Landmark size={17} /> Déclaration DGI–CNSS <span className="decl-pastille decl-pastille-non-lue">À venir</span></h2>
            <p>La préparation de l’annexe de déclaration unique sera proposée ultérieurement. Son format officiel reste à confirmer.</p>
            <p>La déclaration sociale affichée ici est distincte de cette annexe et aucun dépôt automatique n’est effectué.</p>
          </section>
        )}

        {/* ── La période ── */}
        <section className="decl-carte">
          <div className="decl-champs">
            <label>
              Mois
              <select value={mois} onChange={e => setMois(Number(e.target.value))}>
                {MOIS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
            <label>
              Année
              <select value={annee} onChange={e => setAnnee(Number(e.target.value))}>
                {[0, 1, 2, 3].map(d => {
                  const a = maintenant.getFullYear() - d
                  return <option key={a} value={a}>{a}</option>
                })}
              </select>
            </label>
            {variantes.length > 0 && (
              <label>
                Forme de paie
                <select value={variante || ''} onChange={e => setVariante(e.target.value)}>
                  {variantes.map(v => <option key={v.cle} value={v.cle}>{v.libelle}</option>)}
                </select>
              </label>
            )}
          </div>
          {variantes.length > 1 && (
            <p className="decl-note">
              <Info size={14} /> Le pays déclare <strong>{variantes.length} formes</strong> de
              déclaration. Elles ne mélangent pas les unités :{' '}
              {variantes.map(v => `${v.libelle.toLowerCase()} (${v.unite})`).join(' · ')}.
            </p>
          )}
        </section>

        {/* ── Ce qu'on regarde : la loi, puis la pratique ── */}
        {references.length > 0 && (
          <section className="decl-carte">
            <h2><Scale size={17} /> Ce qui impose et ce qui formate</h2>
            <ul className="decl-refs">
              {references.map((r, i) => (
                <li key={`${r.reference}-${i}`}>
                  <span className={`decl-pastille decl-pastille-${r.lu ? 'lue' : 'non-lue'}`}>
                    {r.lu ? <Check size={12} /> : <ShieldQuestion size={12} />}
                    {r.lu ? 'texte lu' : 'non lu'}
                  </span>
                  <span className="decl-ref-texte">{r.reference}</span>
                  {r.url && (
                    <a href={r.url} target="_blank" rel="noreferrer">source</a>
                  )}
                </li>
              ))}
            </ul>
            <p className="decl-note">
              <Info size={14} /> Un texte <em>lu</em> fonde une règle opposable. Un texte
              <em> non lu</em> n'est cité que pour dire qu'il existe : le produit ne s'en sert
              pas pour calculer.
            </p>
          </section>
        )}

        {/* ── Le refus, quand le pays n'a pas de forme prouvée ── */}
        {codePays && gabarit && !gabarit.ok && (
          <section className="decl-carte decl-carte-refus">
            <h2><ShieldQuestion size={17} /> Ce pays ne peut pas encore produire sa déclaration</h2>
            <p className="decl-motif">{gabarit.motif}</p>
            {gabarit.a_faire?.length > 0 && (
              <ul className="decl-a-faire">
                {gabarit.a_faire.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            )}
            {etatDesSources && (
              <p className="decl-note">
                <Info size={14} /> {etatDesSources.message}
              </p>
            )}
          </section>
        )}

        {/* ── La déclaration construite ── */}
        {declaration?.ok && (
          <>
            <section className="decl-carte">
              <h2>
                <Landmark size={17} /> En-tête
                {dimensions?.ok && (
                  <span className="decl-dim">
                    {dimensions.entete} colonne(s) d'en-tête · {dimensions.lignes} de ligne
                  </span>
                )}
              </h2>
              <table className="decl-table decl-table-entete">
                <tbody>
                  {declaration.colonnes.entete.map(c => (
                    <tr key={c.cle}>
                      <th>{c.colonne}</th>
                      <td className="decl-libelle">{c.libelle}</td>
                      <td className={declaration.entete[c.cle] === '' ? 'decl-vide' : 'decl-valeur'}>
                        {declaration.entete[c.cle] === ''
                          ? <span>— vide —</span>
                          : declaration.entete[c.cle]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="decl-carte">
              <h2>
                <Building2 size={17} /> Travailleurs déclarés
                <span className="decl-dim">
                  {declaration.totaux.travailleurs} ligne(s)
                </span>
              </h2>
              {declaration.lignes.length === 0 ? (
                <p className="decl-note">
                  <Info size={14} /> Aucun bulletin sur la période. Une déclaration à zéro
                  travailleur n'est pas une déclaration vide : c'est un mois sans paie.
                </p>
              ) : (
                <div className="decl-scroll">
                  <table className="decl-table">
                    <thead>
                      <tr>
                        {declaration.colonnes.lignes.map(c => (
                          <th key={c.cle} title={c.libelle}>{c.colonne}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {declaration.lignes.map((ligne, i) => (
                        <tr key={i}>
                          {declaration.colonnes.lignes.map(c => (
                            <td key={c.cle} className={ligne[c.cle] === '' ? 'decl-vide' : ''}>
                              {ligne[c.cle] === '' ? '—' : ligne[c.cle]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="decl-note">
                <Info size={14} /> Les colonnes s'appellent par leur lettre, comme sur l'imprimé.
                Survolez un en-tête pour lire son libellé complet.
              </p>
            </section>

            {/* ── Les alertes ── */}
            {declaration.alertes.length > 0 && (
              <section className="decl-carte">
                <h2><AlertTriangle size={17} /> Ce qui bloque</h2>
                <ul className="decl-alertes">
                  {declaration.alertes.map((a, i) => (
                    <li key={i} className={`decl-alerte decl-alerte-${a.gravite}`}>
                      {a.texte}
                    </li>
                  ))}
                </ul>
                {!declaration.deposable && (
                  <p className="decl-note decl-note-forte">
                    <X size={14} /> Fichier <strong>non déposable</strong>. Les cellules
                    manquantes restent vides : un zéro déclaré serait une fausse déclaration.
                  </p>
                )}
              </section>
            )}

            {/* ── L'écart de taux ── */}
            {ecart && ecart.saisi && (
              <section className="decl-carte">
                <h2><Scale size={17} /> Écart de taux</h2>
                <div className="decl-ecart">
                  <div>
                    <span className="decl-etiquette">Fourchette des branches</span>
                    <strong>{ecart.fourchette_employeur
                      ? `${ecart.fourchette_employeur.min.toFixed(2)} – ${ecart.fourchette_employeur.max.toFixed(2)} %`
                      : '—'}</strong>
                  </div>
                  <div>
                    <span className="decl-etiquette">Taux saisi (employeur)</span>
                    <strong>{ecart.taux_employeur ?? '—'} %</strong>
                  </div>
                  <div>
                    <span className="decl-etiquette">Attendu (salarié)</span>
                    <strong>{ecart.taux_salarie_attendu ?? '—'} %</strong>
                  </div>
                </div>
                {ecart.indicatif && (
                  <p className="decl-note decl-note-avert">
                    <ShieldQuestion size={14} /> Contrôle <strong>INDICATIF</strong> :
                    aucun décret fixant ces taux n'a été lu. Ce n'est pas la preuve
                    d'une erreur, mais le taux déclaré n'est pas adossé à un texte.
                  </p>
                )}
              </section>
            )}
          </>
        )}

        {/* ── La forme déclarée, pour information ── */}
        {source('cnss_listes_nominatives', codePays) && (
          <section className="decl-carte decl-carte-discrete">
            <h2><Info size={17} /> D'où vient cette forme</h2>
            {(() => {
              const s = source('cnss_listes_nominatives', codePays)
              const a = autoriteDe('cnss_listes_nominatives', codePays)
              return (
                <>
                  <p>
                    <strong>{s.reference}</strong>
                    {a && <> — {a.libelle}</>}
                  </p>
                  {s.url && <a href={s.url} target="_blank" rel="noreferrer">Consulter la source</a>}
                  {s.ne_dit_pas?.length > 0 && (
                    <ul className="decl-a-faire">
                      {s.ne_dit_pas.map((t, i) => <li key={i}>{t}</li>)}
                    </ul>
                  )}
                </>
              )
            })()}
            <p className="decl-note">
              <Info size={14} /> Cet écran ne décrit pas la forme de la déclaration :
              il la <em>lit</em> dans la fiche du pays. C'est pour cela qu'il n'a pas
              besoin d'être modifié quand un pays change de forme.
            </p>
          </section>
        )}
      </main>
    </CoqueAdmin>
  )
}
