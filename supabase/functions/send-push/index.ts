import { adminSessionAllowed } from '../_shared/admin-session.js'
import { pushSubscriptionScopes } from '../_shared/push-subscription-scopes.js'
// supabase/functions/send-push/index.ts

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL =
  Deno.env.get("SUPABASE_URL") ?? "https://cxggndvhwdolbtyezjde.supabase.co";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";

const PUSH_TRIGGER_SECRET = Deno.env.get("PUSH_TRIGGER_SECRET") ?? "";

if (!SUPABASE_URL) throw new Error("SUPABASE_URL manquant");
if (!SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY manquant");
if (!VAPID_PUBLIC_KEY) throw new Error("VAPID_PUBLIC_KEY manquant");
if (!VAPID_PRIVATE_KEY) throw new Error("VAPID_PRIVATE_KEY manquant");
// PUSH_TRIGGER_SECRET is a compatibility fallback; the authoritative trigger
// secret is read from the protected database parameter `push_secret` at runtime.

webpush.setVapidDetails(
  "mailto:contact@en-check.app",
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
);

type SendPushPayload = {
  user_type?: "admin" | "employee";
  enterprise_id?: string | null;
  user_ids?: string[] | null;

  title?: string;
  body?: string;
  url?: string;
  tag?: string;

  severity?: "info" | "warning" | "critical";
  requireInteraction?: boolean;
  vibrate?: number[];
};

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-push-trigger-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

function jsonResponse(status: number, data: unknown) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function secretMatches(candidate: string, expected: string) {
  if (!candidate || !expected || candidate.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < candidate.length; i++) difference |= candidate.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

async function isTriggerSecretAuthorized(candidate: string | null) {
  if (!candidate) return false;
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await client.from('encheck_parametres').select('valeur').eq('cle', 'push_secret').maybeSingle();
  const databaseSecret = !error && typeof data?.valeur === 'string' ? data.valeur : '';
  return secretMatches(candidate, databaseSecret) || secretMatches(candidate, PUSH_TRIGGER_SECRET);
}

async function isSuperAdminCaller(authHeader: string | null) {
  if (!authHeader?.toLowerCase().startsWith("bearer ")) return false;

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData?.user) return false;
  if (!await adminSessionAllowed(createClient, SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY'), authHeader)) return false;

  const userId = authData.user.id;

  const { data: adminRow, error } = await supabase
    .from("admins")
    .select("id, role, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return false;
  if (!adminRow) return false;
  if (adminRow.is_active !== true) return false;

  return adminRow.role === "super_admin";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" });
  }

  // Auth:
  // - DB trigger: header x-push-trigger-secret
  // - UI superadmin: Authorization Bearer + check role super_admin
  const triggerSecret = req.headers.get("x-push-trigger-secret");
  const authHeader = req.headers.get("authorization");

  const authorizedByTrigger = await isTriggerSecretAuthorized(triggerSecret);
  const authorizedBySuperAdmin = await isSuperAdminCaller(authHeader);

  if (!authorizedByTrigger && !authorizedBySuperAdmin) {
    return jsonResponse(401, { error: "unauthorized" });
  }

  let payload: SendPushPayload;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(400, { error: "invalid_json" });
  }

  const {
    user_type,
    enterprise_id = null,
    user_ids = null,
    title = "En-Check",
    body = "",
    url = "/",
    tag = "encheck",
    severity = "info",
    requireInteraction = false,
    vibrate,
  } = payload;

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const scopes = pushSubscriptionScopes(enterprise_id, user_ids);
  const results = await Promise.all(scopes.map(async (scope) => {
    let query = supabase
      .from("push_subscriptions")
      .select("id, endpoint, keys_p256dh, keys_auth")
      .eq("is_active", true);

    if (user_type) query = query.eq("user_type", user_type);
    if (scope.enterpriseId) query = query.eq("enterprise_id", scope.enterpriseId);
    else if (!scope.allEnterprises) query = query.is("enterprise_id", null);
    if (scope.userIds.length > 0) query = query.in("user_id", scope.userIds);
    return query;
  }));

  const queryError = results.find((result) => result.error)?.error;
  if (queryError) return jsonResponse(500, { error: queryError.message });
  // Un compte peut avoir plusieurs abonnements, mais un endpoint ne doit partir
  // qu'une fois, même s'il correspond au périmètre entreprise et individuel.
  const subs = [...new Map(results.flatMap((result) => result.data || []).map((row) => [row.id, row])).values()];

  if (subs.length === 0) {
    return jsonResponse(200, { sent: 0, failed: 0, total: 0 });
  }

  const finalVibrate =
    vibrate ??
    (severity === "critical"
      ? [250, 100, 250, 100, 250]
      : severity === "warning"
      ? [200, 80, 200]
      : [200, 100, 200]);

  const pushPayload = JSON.stringify({
    title,
    body,
    url,
    tag,
    severity,
    requireInteraction: severity === "critical" ? true : !!requireInteraction,
    vibrate: finalVibrate,
  });

  let sent = 0;
  let failed = 0;

  for (const s of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: s.endpoint,
          keys: { p256dh: s.keys_p256dh, auth: s.keys_auth },
        },
        pushPayload,
      );
      sent++;
    } catch (e: any) {
      failed++;

      const statusCode = e?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await supabase
          .from("push_subscriptions")
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq("id", s.id);
      }
    }
  }

  return jsonResponse(200, { sent, failed, total: subs.length });
});