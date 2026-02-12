import { supabase } from '../supabase';

export interface SitePreferences {
  id: string;
  language: string;
  currency: string;
  timezone: string;
  date_format: string;
  time_format: string;
  admin_theme: 'light' | 'dark' | 'auto';
  notifications: {
    email_reservations: boolean;
    email_orders: boolean;
    email_reviews: boolean;
  };
  order_settings: {
    delivery_fee: number;
    tax_rate: number;
    free_delivery_threshold: number;
    prep_time: number;
  };
}

const DEFAULT_SITE_PREFERENCES: Omit<SitePreferences, 'id'> = {
  language: 'fr',
  currency: 'FCFA',
  timezone: 'Africa/Abidjan',
  date_format: 'DD/MM/YYYY',
  time_format: '24h',
  admin_theme: 'light',
  notifications: {
    email_reservations: true,
    email_orders: true,
    email_reviews: true
  },
  order_settings: {
    delivery_fee: 1000,
    tax_rate: 18,
    free_delivery_threshold: 0,
    prep_time: 30
  }
};

const isMissingPreferencesTableError = (error: any) => error?.code === 'PGRST205';

const getMissingTableErrorMessage = () =>
  "La table 'site_preferences' est introuvable. Exécutez la migration 'supabase/migrations/002_site_preferences.sql' puis rechargez l'application.";

export const getSitePreferences = async () => {
  try {
    const { data, error } = await supabase
      .from('site_preferences')
      .select('*')
      .limit(1)
      .single();

    // If no row exists (shouldn't happen with migration, but safe fallback)
    if (error && error.code === 'PGRST116') {
      return { success: true, data: null };
    }

    if (error) {
      if (isMissingPreferencesTableError(error)) {
        return {
          success: true,
          warning: getMissingTableErrorMessage(),
          data: {
            id: 'missing-table-fallback',
            ...DEFAULT_SITE_PREFERENCES
          } as SitePreferences
        };
      }
      throw error;
    }

    return { success: true, data: data as SitePreferences };
  } catch (error: any) {
    console.error('Error fetching preferences:', error);
    return { success: false, error: error.message };
  }
};

export const updateSitePreferences = async (preferencesData: Partial<SitePreferences>) => {
  try {
    // Check if record exists
    const { data: existing, error: existingError } = await supabase
      .from('site_preferences')
      .select('id')
      .limit(1)
      .single();

    if (existingError && existingError.code !== 'PGRST116') {
      if (isMissingPreferencesTableError(existingError)) {
        return { success: false, error: getMissingTableErrorMessage() };
      }
      throw existingError;
    }

    let result;

    const payload = {
      ...preferencesData,
      updated_at: new Date().toISOString()
    };

    if (existing) {
      result = await supabase
        .from('site_preferences')
        .update(payload)
        .eq('id', existing.id)
        .select()
        .single();
    } else {
      result = await supabase
        .from('site_preferences')
        .insert([payload])
        .select()
        .single();
    }

    const { data, error } = result;

    if (error) {
      if (isMissingPreferencesTableError(error)) {
        return { success: false, error: getMissingTableErrorMessage() };
      }
      throw error;
    }

    return { success: true, data };
  } catch (error: any) {
    console.error('Error updating preferences:', error);
    return { success: false, error: error.message };
  }
};
