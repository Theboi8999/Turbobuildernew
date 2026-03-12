-- TurboBuilder Database Setup
-- Run this in Supabase SQL Editor

-- Profiles table
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  is_authorized BOOLEAN DEFAULT FALSE,
  is_admin BOOLEAN DEFAULT FALSE,
  generation_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Authorized emails (pre-authorize before signup)
CREATE TABLE IF NOT EXISTS authorized_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  added_by UUID REFERENCES profiles(id),
  added_at TIMESTAMPTZ DEFAULT NOW()
);

-- Generations table
CREATE TABLE IF NOT EXISTS generations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  system_type TEXT NOT NULL CHECK (system_type IN ('builder', 'modeling', 'project')),
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'researching', 'generating', 'complete', 'failed')),
  progress INTEGER DEFAULT 0,
  spec_items JSONB DEFAULT '[]',
  output_url TEXT,
  output_metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Function to increment generation count
CREATE OR REPLACE FUNCTION increment_generation_count(user_id UUID)
RETURNS VOID AS $$
  UPDATE profiles SET generation_count = generation_count + 1 WHERE id = user_id;
$$ LANGUAGE SQL;

-- RLS Policies
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE authorized_emails ENABLE ROW LEVEL SECURITY;

-- Profiles: users can read/update own profile
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Service role full access profiles" ON profiles FOR ALL USING (auth.role() = 'service_role');

-- Generations: users can CRUD own generations
CREATE POLICY "Users can view own generations" ON generations FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own generations" ON generations FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Service role full access generations" ON generations FOR ALL USING (auth.role() = 'service_role');

-- Authorized emails: only service role
CREATE POLICY "Service role full access auth emails" ON authorized_emails FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Admins can view auth emails" ON authorized_emails FOR SELECT USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = TRUE)
);

-- Storage bucket for generation outputs
INSERT INTO storage.buckets (id, name, public) VALUES ('generations', 'generations', true) ON CONFLICT DO NOTHING;

CREATE POLICY "Public can read generations" ON storage.objects FOR SELECT USING (bucket_id = 'generations');
CREATE POLICY "Service role can upload generations" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'generations' AND auth.role() = 'service_role');

-- Pre-authorize owner email
INSERT INTO authorized_emails (email, added_by) 
VALUES ('zack@myerscough.info', NULL) 
ON CONFLICT (email) DO NOTHING;

SELECT 'Setup complete!' as result;
