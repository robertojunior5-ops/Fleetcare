-- FleetCare - Schema SQL para Supabase (PostgreSQL)
-- Execute este script uma única vez no SQL Editor do painel do Supabase.

-- 1. Usuários do sistema (protegida por RLS: acesso exclusivo via SUPABASE_SERVICE_ROLE_KEY no servidor)
CREATE TABLE IF NOT EXISTS public.fleet_users (
  id text PRIMARY KEY,
  name text NOT NULL,
  username text NOT NULL UNIQUE,
  email text,
  auth_user_id uuid,
  role text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  permissions jsonb NOT NULL,
  password_hash text NOT NULL,
  password_salt text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.fleet_users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.fleet_users ADD COLUMN IF NOT EXISTS auth_user_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS idx_fleet_users_email ON public.fleet_users (lower(email)) WHERE email IS NOT NULL;

ALTER TABLE public.fleet_users ENABLE ROW LEVEL SECURITY;

-- 2. Frota de veículos
CREATE TABLE IF NOT EXISTS public.fleet_vehicles (
  id text PRIMARY KEY,
  plate text NOT NULL,
  brand text NOT NULL,
  model text NOT NULL,
  year integer NOT NULL,
  engine text NOT NULL DEFAULT '',
  fuel_type text NOT NULL,
  renavam text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '',
  owner_document text NOT NULL DEFAULT '',
  insurance text NOT NULL DEFAULT '',
  sub_fleet text NOT NULL DEFAULT '',
  tag text NOT NULL DEFAULT '',
  driver text NOT NULL DEFAULT '',
  current_km integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'operacional',
  oil_interval_km integer NOT NULL DEFAULT 10000,
  last_oil_km integer NOT NULL DEFAULT 0,
  last_oil_date text NOT NULL DEFAULT '',
  spark_plug_interval_km integer NOT NULL DEFAULT 30000,
  last_spark_plug_km integer NOT NULL DEFAULT 0,
  last_spark_plug_date text NOT NULL DEFAULT '',
  timing_belt_interval_km integer NOT NULL DEFAULT 50000,
  last_timing_belt_km integer NOT NULL DEFAULT 0,
  last_timing_belt_date text NOT NULL DEFAULT '',
  brake_interval_km integer NOT NULL DEFAULT 25000,
  last_brake_km integer NOT NULL DEFAULT 0,
  last_brake_date text NOT NULL DEFAULT '',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Motoristas da empresa
CREATE TABLE IF NOT EXISTS public.fleet_drivers (
  id text PRIMARY KEY,
  name text NOT NULL,
  cpf text NOT NULL,
  phone text NOT NULL DEFAULT '',
  cnh_number text NOT NULL,
  cnh_category text NOT NULL,
  cnh_expiry text NOT NULL,
  status text NOT NULL DEFAULT 'ativo',
  photo_url text,
  cnh_photo_url text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Categorias de peças do estoque
CREATE TABLE IF NOT EXISTS public.fleet_part_categories (
  name text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.fleet_part_categories (name)
VALUES
  ('Lubrificantes'),
  ('Filtros'),
  ('Ignição'),
  ('Correias'),
  ('Freios'),
  ('Outros')
ON CONFLICT (name) DO NOTHING;

-- 5. Estoque de peças e insumos
CREATE TABLE IF NOT EXISTS public.fleet_parts (
  id text PRIMARY KEY,
  sku text NOT NULL,
  name text NOT NULL,
  category text NOT NULL,
  quantity integer NOT NULL DEFAULT 0,
  min_quantity integer NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'un',
  unit_cost numeric(12, 2) NOT NULL DEFAULT 0,
  supplier text,
  last_restock_date text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Ordens de serviço e manutenções
CREATE TABLE IF NOT EXISTS public.fleet_maintenance_records (
  id text PRIMARY KEY,
  vehicle_id text NOT NULL,
  category text NOT NULL,
  type text NOT NULL,
  date text NOT NULL,
  odometer_km integer NOT NULL DEFAULT 0,
  workshop text NOT NULL DEFAULT '',
  technician text NOT NULL DEFAULT '',
  labor_cost numeric(12, 2) NOT NULL DEFAULT 0,
  parts_cost numeric(12, 2) NOT NULL DEFAULT 0,
  total_cost numeric(12, 2) NOT NULL DEFAULT 0,
  parts_used jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Multas de trânsito
CREATE TABLE IF NOT EXISTS public.fleet_fines (
  id text PRIMARY KEY,
  driver_id text NOT NULL,
  vehicle_id text NOT NULL,
  date text NOT NULL,
  due_date text NOT NULL,
  auto_number text NOT NULL,
  infraction text NOT NULL,
  gravity text NOT NULL,
  points integer NOT NULL DEFAULT 0,
  amount numeric(12, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pendente',
  location text NOT NULL DEFAULT '',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Índices para consultas frequentes
CREATE INDEX IF NOT EXISTS idx_fleet_vehicles_plate ON public.fleet_vehicles (plate);
CREATE INDEX IF NOT EXISTS idx_fleet_maintenance_date ON public.fleet_maintenance_records (date DESC);
CREATE INDEX IF NOT EXISTS idx_fleet_fines_date ON public.fleet_fines (date DESC);

-- Segurança: habilita RLS em todas as 7 tabelas e bloqueia acesso direto via anon/authenticated.
-- Todas as leituras e gravações são autorizadas exclusivamente pelo servidor backend (service_role) após validação de sessão e permissões (RBAC).
ALTER TABLE public.fleet_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fleet_drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fleet_part_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fleet_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fleet_maintenance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fleet_fines ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.fleet_users,
  public.fleet_vehicles,
  public.fleet_drivers,
  public.fleet_part_categories,
  public.fleet_parts,
  public.fleet_maintenance_records,
  public.fleet_fines
FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.fleet_users,
  public.fleet_vehicles,
  public.fleet_drivers,
  public.fleet_part_categories,
  public.fleet_parts,
  public.fleet_maintenance_records,
  public.fleet_fines
TO service_role;


-- Migração: último acesso + backups em nuvem
ALTER TABLE public.fleet_users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
CREATE TABLE IF NOT EXISTS public.fleet_backups (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT '',
  label text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'manual',
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  data jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fleet_backups_created ON public.fleet_backups (created_at DESC);
ALTER TABLE public.fleet_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fleet_backups FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fleet_backups TO service_role;
