import dotenv from 'dotenv';

dotenv.config();

const DEV_JWT_FALLBACK = 'dev-only-virtual-music-cinema-secret-key-change-me';

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeOrigin(origin: string | undefined): string {
  return cleanEnvValue(origin).replace(/\/+$/, '');
}

const nodeEnv = cleanEnvValue(process.env.NODE_ENV) || 'development';
const isProduction = nodeEnv === 'production';

const frontendUrl = normalizeOrigin(
  process.env.FRONTEND_URL || (isProduction ? '' : 'http://localhost:5173')
);

const rawCorsOrigins = (
  cleanEnvValue(process.env.CORS_ORIGINS) ||
  cleanEnvValue(process.env.FRONTEND_URL) ||
  (isProduction ? '' : 'http://localhost:5173')
)
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

if (frontendUrl && !rawCorsOrigins.includes(frontendUrl)) {
  rawCorsOrigins.push(frontendUrl);
}

const supabaseUrl = normalizeOrigin(process.env.SUPABASE_URL);
const supabaseAnonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY);
const supabaseServiceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  isProduction,
  frontendUrl,
  corsOrigins: rawCorsOrigins,
  supabaseUrl,
  supabaseAnonKey,
  supabaseServiceRoleKey,
  jwtSecret:
    cleanEnvValue(process.env.JWT_SECRET) || (isProduction ? '' : DEV_JWT_FALLBACK),
  youtubeApiKey: cleanEnvValue(process.env.YOUTUBE_API_KEY),
};

export const isSupabaseConfigured = Boolean(
  env.supabaseUrl &&
    env.supabaseServiceRoleKey &&
    !env.supabaseUrl.includes('your-project-id') &&
    !env.supabaseServiceRoleKey.includes('your-supabase')
);

export interface SupabaseConfigInspection {
  urlValid: boolean;
  urlHost: string | null;
  urlIssue: string | null;
  keyRole: string;
  keyProjectRef: string | null;
  keyIssue: string | null;
}

export function inspectSupabaseConfig(): SupabaseConfigInspection {
  let urlValid = false;
  let urlHost: string | null = null;
  let urlIssue: string | null = null;

  if (!env.supabaseUrl) {
    urlIssue = 'SUPABASE_URL is empty';
  } else {
    try {
      const parsed = new URL(env.supabaseUrl);
      urlHost = parsed.host;
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        urlIssue = `Invalid protocol "${parsed.protocol}" (expected https://). Do not use a PostgreSQL connection string.`;
      } else if (parsed.hostname === 'supabase.com' || parsed.pathname.includes('/dashboard')) {
        urlIssue =
          'SUPABASE_URL points to the Supabase dashboard instead of the Project API URL (https://<project-ref>.supabase.co).';
      } else {
        urlValid = true;
      }
    } catch {
      urlIssue = 'SUPABASE_URL is not a valid URL (must start with https://).';
    }
  }

  let keyRole = 'unknown';
  let keyProjectRef: string | null = null;
  let keyIssue: string | null = null;

  if (!env.supabaseServiceRoleKey) {
    keyIssue = 'SUPABASE_SERVICE_ROLE_KEY is empty';
  } else if (env.supabaseServiceRoleKey.startsWith('sb_publishable_')) {
    keyRole = 'publishable';
    keyIssue = 'SUPABASE_SERVICE_ROLE_KEY is a publishable key; use the secret/service_role key.';
  } else if (env.supabaseServiceRoleKey.startsWith('sb_secret_')) {
    keyRole = 'secret';
  } else if (env.supabaseServiceRoleKey.startsWith('eyJ')) {
    try {
      const parts = env.supabaseServiceRoleKey.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(
          Buffer.from(parts[1], 'base64url').toString('utf-8')
        ) as { role?: string; ref?: string };
        keyRole = payload.role || 'unknown';
        keyProjectRef = payload.ref || null;
        if (keyRole === 'anon') {
          keyIssue = 'SUPABASE_SERVICE_ROLE_KEY has role="anon"; use the service_role key.';
        } else if (
          keyProjectRef &&
          urlHost &&
          !urlHost.startsWith(`${keyProjectRef}.`)
        ) {
          keyIssue = `Key project ref "${keyProjectRef}" does not match SUPABASE_URL host "${urlHost}".`;
        }
      }
    } catch {
      keyIssue = 'SUPABASE_SERVICE_ROLE_KEY JWT payload could not be decoded.';
    }
  }

  return { urlValid, urlHost, urlIssue, keyRole, keyProjectRef, keyIssue };
}

export function validateStartupEnv(): void {
  if (!env.isProduction) return;

  const missing: string[] = [];
  if (!env.jwtSecret || env.jwtSecret === DEV_JWT_FALLBACK || env.jwtSecret.length < 16) {
    missing.push('JWT_SECRET (min 16 characters)');
  }
  if (env.corsOrigins.length === 0) {
    missing.push('CORS_ORIGINS (or FRONTEND_URL)');
  }
  if (!isSupabaseConfigured) {
    missing.push('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  } else {
    const inspection = inspectSupabaseConfig();
    if (!inspection.urlValid && inspection.urlIssue) {
      missing.push(`SUPABASE_URL invalid: ${inspection.urlIssue}`);
    }
    if (inspection.keyIssue) {
      console.warn(`[VelvetScreen Backend] WARNING: ${inspection.keyIssue}`);
    }
  }

  if (missing.length > 0) {
    console.error(
      `[VelvetScreen Backend] FATAL: Invalid or missing production environment variables:\n  - ${missing.join(
        '\n  - '
      )}`
    );
    process.exit(1);
  }
}
