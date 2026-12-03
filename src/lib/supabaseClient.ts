import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PublicConfig } from './types';

// Session storage adapter: the session survives a page refresh but is cleared when the tab closes
// (never written to long-lived localStorage). Falls back to memory if sessionStorage is unavailable.
const memoryStore = new Map<string, string>();
const inMemoryStorage = {
  getItem: (key: string): string | null => {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return memoryStore.get(key) ?? null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      window.sessionStorage.setItem(key, value);
    } catch {
      memoryStore.set(key, value);
    }
  },
  removeItem: (key: string): void => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      memoryStore.delete(key);
    }
  },
};

const FALLBACK_CONFIG: PublicConfig = {
  supabaseUrl:
    import.meta.env.VITE_SUPABASE_URL || 'https://axhfjaytznwzbbvqlrjq.supabase.co',
  supabasePublishableKey:
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable_UXhBA9usU-Uwxs2-EFNVSA_9mHqh_ua',
  projectRef: 'axhfjaytznwzbbvqlrjq',
  source: 'public_handoff',
};

let cachedClient: SupabaseClient | null = null;
let cachedConfig: PublicConfig | null = null;
let initPromise: Promise<{ client: SupabaseClient; config: PublicConfig }> | null = null;

async function resolvePublicConfig(): Promise<PublicConfig> {
  try {
    const res = await fetch('/api/public-config', { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const cfg = (await res.json()) as PublicConfig;
      if (cfg.supabaseUrl && cfg.supabasePublishableKey) {
        return cfg;
      }
    }
  } catch {
    // Fallback cleanly if running in static build without Express API
  }
  return FALLBACK_CONFIG;
}

export async function getSupabaseRuntime(): Promise<{
  client: SupabaseClient;
  config: PublicConfig;
}> {
  if (cachedClient && cachedConfig) {
    return { client: cachedClient, config: cachedConfig };
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const config = await resolvePublicConfig();

    const client = createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: {
        storage: inMemoryStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });

    cachedClient = client;
    cachedConfig = config;
    return { client, config };
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}
