
CREATE TABLE IF NOT EXISTS site_preferences (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  language varchar(10) DEFAULT 'fr',
  currency varchar(10) DEFAULT 'FCFA',
  timezone varchar(50) DEFAULT 'Africa/Abidjan',
  date_format varchar(20) DEFAULT 'DD/MM/YYYY',
  time_format varchar(10) DEFAULT '24h',
  admin_theme varchar(10) DEFAULT 'light',
  notifications jsonb DEFAULT '{"email_reservations": true, "email_orders": true, "email_reviews": true}'::jsonb,
  order_settings jsonb DEFAULT '{"delivery_fee": 1000, "tax_rate": 18, "free_delivery_threshold": 0, "prep_time": 30}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Enable RLS
ALTER TABLE site_preferences ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users (admins) to read and update
CREATE POLICY "Admins can manage preferences"
  ON site_preferences
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Insert default row if not exists
INSERT INTO site_preferences (id) VALUES (uuid_generate_v4()) ON CONFLICT DO NOTHING;
