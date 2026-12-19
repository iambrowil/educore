import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabasePublicKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  '';

/**
 * True only when the public Supabase project URL and publishable/anon key are present.
 * Never place SUPABASE_SERVICE_ROLE_KEY in client environment variables.
 */
export const isSupabaseConfigured =
  supabaseUrl.length > 0 &&
  supabasePublicKey.length > 0 &&
  /^https?:\/\//i.test(supabaseUrl);

/**
 * Shared browser Supabase client for EduCore's React + Vite SPA.
 * Supports both Supabase's newer publishable key (VITE_SUPABASE_PUBLISHABLE_KEY)
 * and the legacy anon key (VITE_SUPABASE_ANON_KEY).
 * Returns null when unconfigured so sandbox preview remains usable without crashing.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublicKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;
