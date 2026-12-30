import { useEffect, useState } from 'react'
import { BookOpen, CircleAlert, FileText, Plus, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { sourcesConventions, suggestionsConventions } from '../lib/referentielConventions'
import ConventionSimulation from './ConventionSimulation'
import ConventionExamenProfil from './ConventionExamenProfil'
import './ConventionProfilEntreprise.css'

const initial = { type: 'catalogue', name: '', model: '', terms: '' }
const cct = 'Convention collective générale du travail'
const details = {
  'bj-cct-2005': { label: 'Convention collective générale du travail · 2005', source: sourcesConventions[0] },
  'bj-absu-2014': { label: 'Accord ABSU-CEP · 2014 (historique)', source: sourcesConventions[1] },
}

export default function ConventionProfilEntreprise({ enterpriseId, countryCode, sector, legacyName, canEdit }) {
  const [profile, setProfile] = useState(null)
  const [profileEnterprise, setProfileEnterprise] = useState(null)
  const [form, setForm] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    supabase.from('enterprise_convention_profiles').select('id,country_code,profile_type,convention_name,catalogue_key,model_key,custom_terms,created_at').eq('enterprise_id', enterpriseId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1)
      .then(({ data, error: readError }) => {
        if (!active) return
        if (readError || !Array.isArray(data)) setError('Impossible de charger le profil conventionnel. Vérifiez vos droits.')
        else { setProfile(data[0] || null); setProfileEnterprise(enterpriseId) }
        setLoading(false)
      }).catch(() => { if (active) { setError('Impossible de charger le profil conventionnel.'); setLoading(false) } })
    return () => { active = false }
  }, [enterpriseId])

  const save = async () => {
    if (saving || !canEdit || !countryCode) return
    const name = type === 'catalogue' ? cct : form.name.trim()
    if (!name || name.length > 255) { setError('Renseignez le nom du profil ou de la convention.'); return }
    setError(''); setNotice(''); setSaving(true)
    const payload = { enterprise_id: enterpriseId, profile_type: type, convention_name: name, catalogue_key: type === 'catalogue' ? 'bj-cct-2005' : null, model_key: type === 'personnalise' && form.model ? form.model : null, custom_terms: type === 'personnalise' ? form.terms.trim() || null : null }
    try {
      const { data, error: saveError } = await supabase.from('enterprise_convention_profiles').insert(payload).select('id,country_code,profile_type,convention_name,catalogue_key,model_key,custom_terms,created_at').single()
      if (saveError || !data) throw new Error('Enregistrement non confirmé. Fermez et rouvrez la fiche avant de réessayer.')
      setProfile(data); setProfileEnterprise(enterpriseId); setEditing(false); setNotice('Profil enregistré, sans effet sur la paie.')
    } catch (err) { setError(err.message || 'Enregistrement non confirmé.') }
    finally { setSaving(false) }
  }
  const type = form.type === 'catalogue' && countryCode !== 'BJ' ? 'autre' : form.type
  const selectedSource = type === 'catalogue' ? details['bj-cct-2005'] : details[form.model]
  const currentSource = profile && details[profile.catalogue_key || profile.model_key]
  const suggestions = suggestionsConventions(countryCode, sector)
  return <section className="cep" aria-label="Profil conventionnel" onKeyDown={(event) => { if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault() }}>
    <div className="cep-head"><div><span className="cep-kicker">PROFIL DE L’ENTREPRISE · {countryCode || 'PAYS NON RENSEIGNÉ'}</span><h3>Convention & dispositions</h3><p>Indiquez le cadre à examiner pour votre entreprise.</p></div>{canEdit && !loading && !error && <button type="button" className="cep-action" disabled={saving || !countryCode} onClick={() => { setForm({ ...initial, type: countryCode === 'BJ' ? 'catalogue' : 'autre' }); setEditing(true); setNotice('') }}><Plus size={16} /> {profile ? 'Modifier le profil' : 'Choisir un profil'}</button>}</div>
    <div className="cep-warning"><ShieldCheck size={18} aria-hidden="true" /><span>Choix documentaire uniquement : aucune applicabilité n’est confirmée et aucune règle de paie n’est modifiée.</span></div>
    {error && <p className="cep-error" role="alert">{error}</p>}{notice && <p role="status" className="cep-success">{notice}</p>}
    {loading ? <p role="status">Chargement du profil…</p> : profile ? <article className="cep-current"><div className="cep-current-title"><BookOpen size={21} aria-hidden="true" /><div><span>PROFIL ENREGISTRÉ · {profile.country_code}</span><h4>{profile.convention_name}</h4></div><b>{profile.profile_type === 'personnalise' ? 'Personnalisé' : profile.profile_type === 'autre' ? 'Saisie libre' : 'Catalogue'}</b></div>
      {profile.country_code !== countryCode && <p className="cep-error"><CircleAlert size={15} /> Le pays a changé depuis ce choix : vérifiez et enregistrez un nouveau profil.</p>}
      {profile.model_key && <p>Modèle de référence : {currentSource?.label || profile.model_key}. Un emprunt ne rend pas cette convention applicable.</p>}
      {profile.custom_terms && <p className="cep-terms">{profile.custom_terms}</p>}
      {currentSource && <p><a href={currentSource.source.url} target="_blank" rel="noreferrer">Consulter la transcription source ↗</a> · {currentSource.source.limites}</p>}
    </article> : !error && <div className="cep-empty"><FileText size={22} /><div><strong>Aucun profil enregistré</strong><p>Choisissez une convention ou créez un profil personnalisé à examiner.</p></div></div>}
    <aside className="cep-suggestions" aria-label="Pistes documentaires">
      <h4>Pistes documentaires à examiner</h4>
      <p>Pays : {countryCode || 'non renseigné'} · Secteur déclaré : {sector?.trim() || 'non renseigné'}. Les suggestions ne confirment pas l’applicabilité et ne modifient ni votre profil ni la paie.</p>
      {suggestions.map((item) => <div className="cep-suggestion" key={item.titre}><strong>{item.titre}</strong><p>{item.motif}</p><p><a href={item.url} target="_blank" rel="noreferrer">{item.lien || 'Consulter la transcription ↗'}</a> · {item.limites}</p></div>)}
      {countryCode === 'BJ' && suggestions.length === 1 && <p>Aucune correspondance sectorielle documentée n’est proposée pour ce libellé. Cela ne signifie pas qu’il n’existe aucune convention de branche.</p>}
      {countryCode !== 'BJ' && <p>Aucune suggestion documentée disponible pour ce pays pour le moment ; vous pouvez renseigner une convention ou un profil personnalisé.</p>}
      <p>À vérifier : activité réelle, champ du texte, signatures, éventuelle extension, version et période applicables. Une piste sectorielle ne peut pas encore être sélectionnée depuis le catalogue ; utilisez la saisie libre si nécessaire.</p>
    </aside>
    {!loading && !error && profile && profileEnterprise === enterpriseId && <ConventionExamenProfil key={`${enterpriseId}:${countryCode}:${profile.id}`} profile={profile} countryCode={countryCode} />}
    {countryCode === 'BJ' && <ConventionSimulation />}
    {legacyName && <p className="cep-legacy">Mention existante dans la fiche employeur : <strong>{legacyName}</strong>. Elle reste inchangée et distincte de ce profil.</p>}
    {editing && <div className="cep-editor"><h4>Quel cadre souhaitez-vous renseigner ?</h4><p>Les sources et conditions d’application restent à vérifier.</p>
      <div className="cep-choices">{countryCode === 'BJ' && <label className={type === 'catalogue' ? 'is-selected' : ''}><input type="radio" name="cep-type" checked={type === 'catalogue'} onChange={() => setForm({ ...form, type: 'catalogue' })} /><span><strong>Choisir une convention</strong><small>Convention générale du Bénin · transcription à vérifier</small></span></label>}
        <label className={type === 'autre' ? 'is-selected' : ''}><input type="radio" name="cep-type" checked={type === 'autre'} onChange={() => setForm({ ...form, type: 'autre' })} /><span><strong>Renseigner une autre convention</strong><small>Son nom et son applicabilité sont à vérifier.</small></span></label>
        <label className={type === 'personnalise' ? 'is-selected' : ''}><input type="radio" name="cep-type" checked={type === 'personnalise'} onChange={() => setForm({ ...form, type: 'personnalise' })} /><span><strong>Créer un profil personnalisé</strong><small>Pour documenter des dispositions propres à l’entreprise.</small></span></label></div>
      {type !== 'catalogue' && <label className="cep-field">{type === 'autre' ? 'Nom de la convention' : 'Nom du profil'}<input maxLength={255} value={form.name} placeholder={type === 'autre' ? 'Nom de la convention à vérifier' : 'Ex. Dispositions internes'} onChange={(e) => setForm({ ...form, name: e.target.value, type })} /></label>}
      {type === 'personnalise' && <><label className="cep-field">Modèle documentaire facultatif<select value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value, type })}><option value="">Aucun modèle</option>{countryCode === 'BJ' && Object.entries(details).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select></label><p className="cep-note">Un modèle sert uniquement de référence : il ne rend pas la convention d’origine applicable. Les règles impératives restent à vérifier.</p><label className="cep-field">Dispositions à examiner <span>facultatif</span><textarea rows={4} maxLength={4000} value={form.terms} placeholder="Décrivez les dispositions propres ou les clauses à examiner…" onChange={(e) => setForm({ ...form, terms: e.target.value, type })} /></label></>}
      {selectedSource && <div className="cep-source"><strong>Source documentaire</strong><a href={selectedSource.source.url} target="_blank" rel="noreferrer">{selectedSource.label} ↗</a><span>{selectedSource.source.limites}</span></div>}
      <div className="cep-actions"><button type="button" disabled={saving} onClick={() => { setEditing(false); setError('') }}>Annuler</button><button type="button" className="cep-action" disabled={saving} onClick={save}>{saving ? 'Enregistrement…' : 'Enregistrer le profil'}</button></div>
    </div>}
  </section>
}
