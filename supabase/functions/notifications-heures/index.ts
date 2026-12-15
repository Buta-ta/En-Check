// Fonction volontairement non déployée tant que les brouillons SQL, les droits
// réels et les règles de paie non mensuelle ne sont pas validés. Générer le
// bundle local avec `npm run build:notifications-heures` avant tout déploiement.
import { createClient } from 'npm:@supabase/supabase-js@2.87.3'
import { creerHandlerNotificationsHeures } from './traitement.generated.js'

const url = Deno.env.get('SUPABASE_URL') || ''
const cle = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const secret = Deno.env.get('NOTIFICATIONS_HEURES_SECRET') || ''
if (!url || !cle || secret.length < 32) throw new Error('Configuration des notifications absente')
const client = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } })
Deno.serve(creerHandlerNotificationsHeures({ client, secret }))
