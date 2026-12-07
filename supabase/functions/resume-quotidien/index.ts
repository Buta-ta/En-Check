import { courrielResume } from '../_shared/courriel-identite.js'
// Déploiement et cron explicitement séparés : ce fichier seul ne programme rien.
import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
import { traiterResumes } from '../_shared/resume-quotidien-traitement.js'
import { selectionnerDestinatairesResume, capaciteResumeDepuisCompte } from '../_shared/resume-quotidien.js'

const url = Deno.env.get('SUPABASE_URL') || ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const secret = Deno.env.get('EMAIL_TRIGGER_SECRET') || ''
const brevo = Deno.env.get('BREVO_API_KEY') || ''
const expediteur = Deno.env.get('MAIL_FROM') || ''
const nomExpediteur = Deno.env.get('MAIL_FROM_NAME') || 'En-Check'
const client = createClient(url, serviceKey, { auth: { persistSession: false } })

function identiques(a: string, b: string) {
  if (a.length !== b.length) return false
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return difference === 0
}
function verifier<T>(resultat: { data: T; error: any }): T {
  if (resultat.error) throw new Error('Lecture ou écriture impossible')
  return resultat.data
}
async function toutes(build: (debut: number, fin: number) => any) {
  const lignes: any[] = []
  for (let page = 0; page < 100; page++) {
    const tranche = verifier<any[]>(await build(page * 500, page * 500 + 499))
    lignes.push(...tranche)
    if (tranche.length < 500) return lignes
  }
  throw new Error('Trop de données pour un seul traitement')
}
async function compte(id: string) {
  const r = await client.auth.admin.getUserById(id)
  if (r.error) throw new Error('Vérification du compte indisponible')
  return r.data.user
}
async function destinataires(enterpriseId: string) {
  const liens = await toutes((a, b) => client.from('admin_entreprises').select('admin_id,enterprise_id,is_active').eq('enterprise_id', enterpriseId).eq('is_active', true).order('admin_id').range(a, b))
  const ids = [...new Set(liens.map((l) => l.admin_id))]
  // Les requêtes .in restent bornées, même si l'entreprise est importante.
  const admins: any[] = [], rolesPersonnalises: any[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const lot = ids.slice(i, i + 100)
    admins.push(...verifier<any[]>(await client.from('admins').select('id,user_id,email,role,is_active,alertes_email').in('id', lot)))
    rolesPersonnalises.push(...verifier<any[]>(await client.from('admin_permission_bindings').select('admin_id').in('admin_id', lot)))
  }
  const employes = await toutes((a, b) => client.from('employees').select('id,user_id,enterprise_id,is_active').eq('enterprise_id', enterpriseId).eq('is_active', true).order('id').range(a, b))
  const adressesVerifiees = await toutes((a, b) => client.from('encheck_adresse_resume').select('employee_id,user_id,enterprise_id,email,confirmed_at').eq('enterprise_id', enterpriseId).order('employee_id').range(a, b))
  const userIds = [...new Set([...admins, ...employes].map((x) => x.user_id).filter(Boolean))] as string[]
  const comptes = []
  for (const id of userIds) { const user = await compte(id); if (user) comptes.push(user) }
  return selectionnerDestinatairesResume({ entrepriseId: enterpriseId, admins, liens, employes, comptes, rolesPersonnalises, adressesVerifiees })
}
async function compter(table: string, enterpriseId: string, personne: any, colonne: string, fenetre: any, extra?: (q: any) => any) {
  let query = client.from(table).select('id', { count: 'exact', head: true })
    .eq('enterprise_id', enterpriseId).gte(colonne, fenetre.debut).lt(colonne, fenetre.fin)
  if (personne.type === 'employe') query = query.eq('employee_id', personne.id)
  if (extra) query = extra(query)
  const r = await query
  if (r.error || typeof r.count !== 'number') throw new Error('Comptage indisponible')
  return r.count
}
const adapter = {
  capaciteFournisseur: async () => {
    if (!brevo) return 0
    const r = await fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': brevo }, signal: AbortSignal.timeout(10000) })
    if (!r.ok) return 0
    return capaciteResumeDepuisCompte(await r.json())
  },
  entreprisesActives: async () => toutes((a, b) => client.from('enterprises').select('id,name,is_active,timezone').eq('is_active', true).order('id').range(a, b)),
  entreprise: async (id: string) => verifier<any>(await client.from('enterprises').select('id,name,is_active,timezone').eq('id', id).maybeSingle()),
  configuration: async (id: string) => verifier<any>(await client.from('encheck_resume_quotidien_config').select('enterprise_id,resume_quotidien_actif').eq('enterprise_id', id).maybeSingle()),
  destinataires,
  preparer: async (enterpriseId: string, jour: string, personne: any) => {
    const r = await client.from('encheck_resume_quotidien_file').upsert({ enterprise_id: enterpriseId, jour_local: jour, destinataire_type: personne.type, destinataire_id: personne.id }, { onConflict: 'enterprise_id,jour_local,destinataire_type,destinataire_id', ignoreDuplicates: true }).select('id')
    return verifier<any[]>(r).length > 0
  },
  reclamer: async (limite: number) => verifier<any[]>(await client.rpc('encheck_resume_quotidien_reclamer', { p_limite: limite })),
  fenetre: async (jour: string, fuseau: string) => {
    const rows = verifier<any[]>(await client.rpc('encheck_resume_quotidien_fenetre', { p_jour: jour, p_fuseau: fuseau }))
    if (rows.length !== 1) throw new Error('Fenêtre indisponible')
    return rows[0]
  },
  resume: async (id: string, personne: any, fenetre: any) => {
    const [pointages, conges, congesTraites, horaires, horairesTraites, corrections, correctionsTraitees] = await Promise.all([
      compter('attendances', id, personne, 'check_time', fenetre),
      compter('leave_requests', id, personne, 'created_at', fenetre),
      compter('leave_requests', id, personne, 'reviewed_at', fenetre),
      compter('schedule_change_requests', id, personne, 'created_at', fenetre),
      compter('schedule_change_requests', id, personne, 'reviewed_at', fenetre),
      compter('encheck_corrections_demandes', id, personne, 'cree_le', fenetre),
      compter('encheck_corrections_demandes', id, personne, 'statue_le', fenetre),
    ])
    return { pointages, conges, congesTraites, horaires, horairesTraites, corrections, correctionsTraitees }
  },
  envoyer: async (entreprise: any, personne: any, jour: string, resume: any) => {
    if (!brevo || !expediteur) throw new Error('Fournisseur non configuré')
    const aucuneActivite = Object.values(resume).every((nombre) => nombre === 0)
    const corps = `Résumé d’activité du ${jour}, de 18 h la veille à 18 h aujourd’hui (heure de l’entreprise).${aucuneActivite ? '\nAucune activité enregistrée sur cette période.' : ''}\nPointages : ${resume.pointages}\nCongés : ${resume.conges} demande(s), ${resume.congesTraites} décision(s)\nHoraires : ${resume.horaires} demande(s), ${resume.horairesTraites} décision(s)\nCorrections de pointage : ${resume.corrections} demande(s), ${resume.correctionsTraitees} décision(s)\nConsultez En-Check pour les détails.`
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'content-type': 'application/json', 'api-key': brevo },
      body: JSON.stringify({ sender: { email: expediteur, name: nomExpediteur }, to: [{ email: personne.email }], subject: `[En-Check] Résumé quotidien — ${entreprise.name || 'Entreprise'}`, textContent: corps, htmlContent: courrielResume(jour, resume) }),
      signal: AbortSignal.timeout(12000),
    })
    if (response.ok) return 'accepte'
    // Un 5xx peut provenir d'un échec après acceptation : ne pas le relancer.
    if (response.status >= 500 || response.status === 408) throw new Error('Réponse incertaine')
    return 'echec'
  },
  terminer: async (id: number, statut: string) => {
    const r = await client.from('encheck_resume_quotidien_file').update({ statut, traite_le: new Date().toISOString() }).eq('id', id).eq('statut', 'en_cours').select('id')
    if (verifier<any[]>(r).length !== 1) throw new Error('Résultat non enregistré')
  },
  terminerAvantEnvoi: async (id: number) => {
    const r = await client.from('encheck_resume_quotidien_file').update({ statut: 'echec', traite_le: new Date().toISOString() }).eq('id', id).eq('statut', 'en_cours').select('id')
    if (verifier<any[]>(r).length !== 1) throw new Error('Résultat non enregistré')
  },
}
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (secret.length < 32 || !identiques(req.headers.get('x-email-secret') || '', secret)) return new Response('Unauthorized', { status: 401 })
  try { return Response.json({ ok: true, ...(await traiterResumes(adapter)) }) }
  catch { return Response.json({ ok: false, error: 'Traitement indisponible' }, { status: 500 }) }
})
