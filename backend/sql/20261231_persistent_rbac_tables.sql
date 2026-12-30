-- CycloneGuard Persistent Application Tables (Supabase / PostgreSQL 17)
-- Applied to project: cyclone-guard (jfyjkjenzmnyorclqbvm, ap-south-1)
-- Safe & idempotent: uses IF NOT EXISTS and ON CONFLICT DO NOTHING.
-- Security: RLS enabled on every table; PUBLIC/anon/authenticated revoked;
--           accessible only via backend SUPABASE_SERVICE_ROLE_KEY.

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id text PRIMARY KEY,
  "timestamp" timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_email text,
  actor_role text,
  action text NOT NULL,
  resource text,
  state text,
  district text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp_desc ON public.audit_logs ("timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_state_district ON public.audit_logs (state, district);

CREATE TABLE IF NOT EXISTS public.verified_overrides (
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS public.field_reports (
  id text PRIMARY KEY,
  status text NOT NULL DEFAULT 'PENDING',
  state text,
  district text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_field_reports_status ON public.field_reports (status);
CREATE INDEX IF NOT EXISTS idx_field_reports_state_district ON public.field_reports (state, district);

CREATE TABLE IF NOT EXISTS public.interstate_requests (
  id text PRIMARY KEY,
  status text NOT NULL DEFAULT 'PENDING',
  origin_state text,
  dest_state text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_interstate_requests_status ON public.interstate_requests (status);

CREATE TABLE IF NOT EXISTS public.operational_requests (
  id text PRIMARY KEY,
  status text NOT NULL DEFAULT 'PENDING',
  state text,
  district text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_operational_requests_status ON public.operational_requests (status);
CREATE INDEX IF NOT EXISTS idx_operational_requests_state_district ON public.operational_requests (state, district);

CREATE TABLE IF NOT EXISTS public.pending_accounts (
  id text PRIMARY KEY,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pending_accounts_status ON public.pending_accounts (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_accounts_email_lower ON public.pending_accounts (lower(email));

CREATE TABLE IF NOT EXISTS public.verified_road_status (
  road_key text PRIMARY KEY,
  status text NOT NULL,
  state text,
  district text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_verified_road_status_state_district ON public.verified_road_status (state, district);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interstate_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_road_status ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.verified_overrides FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.field_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.interstate_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.operational_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.pending_accounts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.verified_road_status FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.audit_logs TO service_role;
GRANT ALL ON TABLE public.verified_overrides TO service_role;
GRANT ALL ON TABLE public.field_reports TO service_role;
GRANT ALL ON TABLE public.interstate_requests TO service_role;
GRANT ALL ON TABLE public.operational_requests TO service_role;
GRANT ALL ON TABLE public.pending_accounts TO service_role;
GRANT ALL ON TABLE public.verified_road_status TO service_role;

-- Seed 6 historical demo optimization runs (deterministic UUIDv5 from local_runs.json)
INSERT INTO public.optimization_runs (
  id, scenario_name, solver_used, demand_multiplier, closed_road_ids, flooded_road_ids,
  total_evac_target, total_assigned, total_unassigned, avg_travel_min, max_travel_min, compute_time_ms, created_at
) VALUES
  ('a611632c-6c6a-5aa4-8129-3cbffadd4d0d', 'Cyclone Karavali — Karnataka Baseline (Demo)', 'OR-Tools Min-Cost Flow', 1.0, '[]'::jsonb, '["r-panambur-port"]'::jsonb, 8450, 8220, 230, 21.4, 38.6, 42, '2026-12-30T14:20:00Z'),
  ('5bbafb78-05e1-5070-a8c7-732eca39f8ca', 'Bay of Bengal Replay — Odisha Coastal (Demo)', 'OR-Tools Min-Cost Flow', 1.15, '["r-puri-marine"]'::jsonb, '[]'::jsonb, 12300, 11940, 360, 24.8, 44.2, 58, '2026-12-30T13:05:00Z'),
  ('b471c1cb-92cd-5ad9-9f08-b955124b0bfc', 'Andhra Pradesh Coastal Surge — Krishna & Guntur (Demo)', 'OR-Tools Min-Cost Flow', 1.05, '[]'::jsonb, '["r-machilipatnam-coast"]'::jsonb, 11120, 10850, 270, 23.1, 41.5, 51, '2026-12-30T11:40:00Z'),
  ('897ebfe4-1d57-552b-bbec-fde1d92406f0', 'North Arabian Sea Replay — Gujarat Kachchh (Demo)', 'NetworkX Successive Shortest Path', 1.0, '["r-jakhau-causeway"]'::jsonb, '["r-mandvi-bypass"]'::jsonb, 9380, 9040, 340, 27.6, 49.0, 63, '2026-12-30T10:15:00Z'),
  ('c47ec2c6-011e-53c5-b576-168c49c5afc6', 'Multi-State East Coast — AP & Odisha Combined (Demo)', 'OR-Tools Min-Cost Flow', 1.25, '["r-gopalpur-link","r-kalingapatnam-bridge"]'::jsonb, '[]'::jsonb, 23450, 22780, 670, 29.2, 52.8, 79, '2026-12-30T08:50:00Z'),
  ('6a756a95-8984-5e94-862d-4f718407a2c4', 'Sundarbans Delta Watch — West Bengal (Demo)', 'OR-Tools Min-Cost Flow', 1.1, '[]'::jsonb, '["r-sagar-ferry-approach"]'::jsonb, 10640, 10310, 330, 26.3, 46.7, 54, '2026-12-30T07:10:00Z')
ON CONFLICT (id) DO NOTHING;

-- Seed 4 Cyclone Karavali verified operational overrides (100% completion baseline)
INSERT INTO public.verified_overrides (entity_type, entity_id, payload) VALUES
  ('shelters', 'auto-s-karnataka-dakshina-kannada-0', '{"capacity":1077,"operational_status":"operational","administrator":"cycloneguard-ops","reason":"Expanded Ullal Cyclone Relief Center by +101 beds (976 -> 1,077) to absorb remaining Dakshina Kannada evacuees","previous_values":{"capacity":976}}'::jsonb),
  ('shelters', 'auto-s-karnataka-udupi-0', '{"capacity":1505,"operational_status":"operational","administrator":"cycloneguard-ops","reason":"Expanded Malpe Cyclone Relief Center by +470 beds (1,035 -> 1,505) to absorb remaining Udupi evacuees","previous_values":{"capacity":1035}}'::jsonb),
  ('inventory', 'auto-s-kerala-kasaragod-0::food_meals', '{"available":12276,"administrator":"cycloneguard-ops","reason":"Dispatched +3,686 meals to Bekal Cyclone Relief Center (Kasaragod) to close 3-day food deficit","previous_value":8590,"source_category":"VERIFIED_ADMIN"}'::jsonb),
  ('inventory', 'auto-s-kerala-kannur-0::water_liters', '{"available":10314,"administrator":"cycloneguard-ops","reason":"Dispatched +3,404 L drinking water to Payyambalam Cyclone Relief Center (Kannur) to close 3-day water deficit","previous_value":6910,"source_category":"VERIFIED_ADMIN"}'::jsonb)
ON CONFLICT (entity_type, entity_id) DO NOTHING;
