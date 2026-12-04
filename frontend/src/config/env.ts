interface FrontendEnvConfig {
  apiUrl: string;
  socketUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  missingRequired: string[];
}

function normalizeUrl(val: string | undefined): string {
  return (val || '').trim().replace(/\/+$/, '');
}

const isProd = import.meta.env.PROD;
const rawApiUrl = normalizeUrl(import.meta.env.VITE_API_URL);
const rawSocketUrl = normalizeUrl(import.meta.env.VITE_SOCKET_URL) || rawApiUrl;
const supabaseUrl = normalizeUrl(import.meta.env.VITE_SUPABASE_URL);
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const missingRequired: string[] = [];
if (isProd) {
  if (!rawApiUrl) missingRequired.push('VITE_API_URL');
  if (!rawSocketUrl) missingRequired.push('VITE_SOCKET_URL');
}

if (isProd && missingRequired.length > 0) {
  console.error(
    `[VelvetScreen] Missing required production environment variables: ${missingRequired.join(', ')}. ` +
      'Configure them in Vercel Project Settings -> Environment Variables and redeploy.'
  );
}

export const frontendEnv: FrontendEnvConfig = {
  apiUrl: isProd ? rawApiUrl : rawApiUrl || 'http://localhost:4000',
  socketUrl: isProd ? rawSocketUrl : rawSocketUrl || 'http://localhost:4000',
  supabaseUrl,
  supabaseAnonKey,
  missingRequired,
};
