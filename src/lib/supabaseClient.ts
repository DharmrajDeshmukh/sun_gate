import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const apiKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
const rawMode = (import.meta.env.VITE_APP_MODE || '').trim().toLowerCase();

function isValidSupabaseUrl(value: string): boolean {
  if (!value) return false;
  if (/YOUR_PROJECT|PASTE_YOUR_|example\.com|placeholder/i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

function isValidSupabaseKey(value: string): boolean {
  if (!value) return false;
  if (/YOUR_ANON|YOUR_KEY|PASTE_YOUR_|placeholder/i.test(value)) return false;
  // Accept both legacy anon JWT keys (eyJ...) and new publishable keys (sb_publishable_...)
  if (value.startsWith('sb_publishable_')) return value.length > 15;
  if (value.startsWith('eyJ')) return value.length > 20;
  return value.length >= 20;
}

export const hasSupabaseConfig = isValidSupabaseUrl(url) && isValidSupabaseKey(apiKey);

// Auto-default to 'shared' whenever valid Supabase URL + Key are present,
// even if VITE_APP_MODE is omitted on Vercel. Only force local if explicitly set to 'local'.
export const isSharedMode = rawMode !== 'local' && hasSupabaseConfig;
export const appMode: 'shared' | 'local' = isSharedMode ? 'shared' : 'local';

export const configWarning: string | null =
  rawMode === 'shared' && !hasSupabaseConfig
    ? 'Shared Mode is enabled (VITE_APP_MODE=shared), but VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_ANON_KEY is missing or invalid. Running safely in Local Mode (Offline Only) until configured.'
    : null;

export const supabase: SupabaseClient | null = isSharedMode
  ? createClient(url, apiKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
