import { createClient, SupabaseClient } from '@supabase/supabase-js';
import dns from 'dns';
import { env, inspectSupabaseConfig, isSupabaseConfigured } from './env.js';

// Prefer IPv4 first on cloud runtimes (e.g., Render) where IPv6 outbound routing can fail
dns.setDefaultResultOrder('ipv4first');

export interface SupabaseDiagnosticState {
  configured: boolean;
  urlHost: string | null;
  keyRole: string;
  reachable: boolean | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastEndpoint: string | null;
  checkedAt: string | null;
}

const initialInspection = inspectSupabaseConfig();

export const supabaseDiagnostics: SupabaseDiagnosticState = {
  configured: isSupabaseConfigured,
  urlHost: initialInspection.urlHost,
  keyRole: initialInspection.keyRole,
  reachable: null,
  lastErrorCode: null,
  lastErrorMessage: initialInspection.urlIssue || initialInspection.keyIssue,
  lastEndpoint: null,
  checkedAt: null,
};

function sanitizeEndpoint(input: RequestInfo | URL): string {
  try {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;
    const u = new URL(raw);
    return `${u.origin}${u.pathname}`;
  } catch {
    return 'unknown-endpoint';
  }
}

const diagnosticFetch: typeof fetch = async (input, init) => {
  const endpoint = sanitizeEndpoint(input);
  const timeoutSignal = AbortSignal.timeout(15_000);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;

  try {
    const response = await fetch(input, { ...init, signal });
    supabaseDiagnostics.lastEndpoint = endpoint;
    supabaseDiagnostics.checkedAt = new Date().toISOString();

    if (!response.ok && response.status >= 500) {
      supabaseDiagnostics.reachable = false;
      supabaseDiagnostics.lastErrorCode = `HTTP_${response.status}`;
      supabaseDiagnostics.lastErrorMessage = `Supabase returned HTTP ${response.status}`;
      console.error(
        `[SupabaseFetch] Server error status=${response.status} endpoint=${endpoint}`
      );
    } else {
      supabaseDiagnostics.reachable = true;
      supabaseDiagnostics.lastErrorCode = null;
      supabaseDiagnostics.lastErrorMessage = null;
    }
    return response;
  } catch (err: any) {
    const cause = err?.cause || {};
    const code = cause.code || err?.code || err?.name || 'FETCH_ERROR';
    const message = cause.message || err?.message || 'Unknown fetch error';

    supabaseDiagnostics.reachable = false;
    supabaseDiagnostics.lastErrorCode = String(code);
    supabaseDiagnostics.lastErrorMessage = String(message);
    supabaseDiagnostics.lastEndpoint = endpoint;
    supabaseDiagnostics.checkedAt = new Date().toISOString();

    console.error('[SupabaseFetch] Request failed:', {
      endpoint,
      name: err?.name,
      message: err?.message,
      causeCode: cause.code,
      causeErrno: cause.errno,
      causeSyscall: cause.syscall,
      causeHostname: cause.hostname,
      causeMessage: cause.message,
    });

    throw err;
  }
};

let supabaseAdmin: SupabaseClient | null = null;

if (isSupabaseConfigured && initialInspection.urlValid) {
  supabaseAdmin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch: diagnosticFetch,
    },
  });
} else if (isSupabaseConfigured && !initialInspection.urlValid) {
  console.error(
    `[Supabase] Client NOT initialized due to invalid SUPABASE_URL: ${initialInspection.urlIssue}`
  );
}

export async function checkSupabaseConnectivity(): Promise<SupabaseDiagnosticState> {
  if (!supabaseAdmin) {
    return supabaseDiagnostics;
  }
  try {
    const { error } = await supabaseAdmin.from('users').select('id').limit(1);
    if (error) {
      supabaseDiagnostics.reachable = false;
      supabaseDiagnostics.lastErrorCode = error.code || 'POSTGREST_ERROR';
      supabaseDiagnostics.lastErrorMessage = error.message;
      console.error('[Supabase] Connectivity probe error:', {
        code: error.code,
        message: error.message,
        hint: error.hint,
      });
    } else {
      supabaseDiagnostics.reachable = true;
      supabaseDiagnostics.lastErrorCode = null;
      supabaseDiagnostics.lastErrorMessage = null;
      console.log(
        `[Supabase] Connectivity verified (host=${supabaseDiagnostics.urlHost}, role=${supabaseDiagnostics.keyRole})`
      );
    }
  } catch (err: any) {
    supabaseDiagnostics.reachable = false;
    supabaseDiagnostics.lastErrorCode = err?.cause?.code || err?.name || 'PROBE_FAILED';
    supabaseDiagnostics.lastErrorMessage = err?.message || 'Probe failed';
  }
  return supabaseDiagnostics;
}

export { supabaseAdmin };
