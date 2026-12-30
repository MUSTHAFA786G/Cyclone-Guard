-- =============================================================================
-- CycloneGuard — Supabase PostgreSQL Schema (Mangaluru Coastal Belt Demo)
-- 7 normalized tables with PKs, FKs, CHECK constraints, FK indexes, and RLS.
-- Run this file first in Supabase SQL Editor, then run supabase/seed.sql.
-- =============================================================================

create extension if not exists pgcrypto;

-- Helper trigger to keep updated_at fresh on mutable tables
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. villages — vulnerable coastal & estuary settlements
create table if not exists public.villages (
  id text primary key,
  name text not null,
  zone text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  population integer not null check (population >= 0),
  evac_target integer not null check (evac_target >= 0 and evac_target <= population),
  vulnerable_share double precision not null check (vulnerable_share between 0 and 1),
  vulnerability text not null check (vulnerability in ('critical', 'high', 'moderate')),
  elevation_m double precision not null,
  surge_risk_m double precision not null check (surge_risk_m >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. shelters — elevated inland emergency shelters
create table if not exists public.shelters (
  id text primary key,
  name text not null,
  type text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  capacity integer not null check (capacity > 0),
  current_occupancy integer not null default 0 check (current_occupancy >= 0 and current_occupancy <= capacity),
  elevation_m double precision not null,
  has_medical boolean not null default false,
  has_generator boolean not null default false,
  has_water_plant boolean not null default false,
  status text not null default 'open' check (status in ('open', 'full', 'standby', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. roads — evacuation road segments & bridges
create table if not exists public.roads (
  id text primary key,
  name text not null,
  from_node text not null,
  to_node text not null,
  distance_km double precision not null check (distance_km > 0),
  travel_min double precision not null check (travel_min > 0),
  risk_level text not null check (risk_level in ('low', 'medium', 'high')),
  is_bridge boolean not null default false,
  status text not null default 'open' check (status in ('open', 'flooded', 'closed')),
  coords jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. optimization_runs — snapshot metadata for each evacuation solve
create table if not exists public.optimization_runs (
  id uuid primary key default gen_random_uuid(),
  scenario_name text not null,
  solver_used text not null,
  demand_multiplier double precision not null default 1.0 check (demand_multiplier between 0.5 and 3.0),
  risk_weight double precision not null default 1.0 check (risk_weight between 0 and 5.0),
  closed_road_ids jsonb not null default '[]'::jsonb,
  flooded_road_ids jsonb not null default '[]'::jsonb,
  total_evac_target integer not null check (total_evac_target >= 0),
  total_assigned integer not null check (total_assigned >= 0),
  total_unassigned integer not null check (total_unassigned >= 0),
  avg_travel_min double precision not null check (avg_travel_min >= 0),
  max_travel_min double precision not null default 0 check (max_travel_min >= 0),
  compute_time_ms double precision not null default 0 check (compute_time_ms >= 0),
  relief_summary jsonb,
  created_at timestamptz not null default now()
);

-- 5. evacuation_assignments — normalized village-to-shelter allocation rows per run
create table if not exists public.evacuation_assignments (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.optimization_runs(id) on delete cascade,
  village_id text not null references public.villages(id) on delete restrict,
  shelter_id text not null references public.shelters(id) on delete restrict,
  evacuees integer not null check (evacuees > 0),
  distance_km double precision not null check (distance_km >= 0),
  travel_min double precision not null check (travel_min >= 0),
  risk_score double precision not null default 0 check (risk_score >= 0),
  uses_flooded boolean not null default false,
  road_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 6. relief_inventory — stock & required supply levels per shelter
create table if not exists public.relief_inventory (
  id uuid primary key default gen_random_uuid(),
  shelter_id text not null references public.shelters(id) on delete cascade,
  item_key text not null,
  item_label text not null,
  unit text not null,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  required_quantity integer not null default 0 check (required_quantity >= 0),
  updated_at timestamptz not null default now(),
  unique (shelter_id, item_key)
);

-- 7. disaster_events — cyclone advisories, road closures, flooding & shelter alerts
create table if not exists public.disaster_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'cyclone_advisory', 'road_closure', 'flooding', 'shelter_alert', 'evacuation_alert'
  )),
  severity text not null check (severity in ('critical', 'warning', 'info')),
  title text not null,
  description text not null default '',
  road_id text references public.roads(id) on delete set null,
  village_id text references public.villages(id) on delete set null,
  shelter_id text references public.shelters(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Updated-at triggers
drop trigger if exists trg_villages_updated_at on public.villages;
create trigger trg_villages_updated_at before update on public.villages
  for each row execute function public.set_updated_at();

drop trigger if exists trg_shelters_updated_at on public.shelters;
create trigger trg_shelters_updated_at before update on public.shelters
  for each row execute function public.set_updated_at();

drop trigger if exists trg_roads_updated_at on public.roads;
create trigger trg_roads_updated_at before update on public.roads
  for each row execute function public.set_updated_at();

drop trigger if exists trg_relief_inventory_updated_at on public.relief_inventory;
create trigger trg_relief_inventory_updated_at before update on public.relief_inventory
  for each row execute function public.set_updated_at();

-- Indexes (including every foreign key column + common filter/sort paths)
create index if not exists idx_villages_vulnerability on public.villages(vulnerability);
create index if not exists idx_shelters_status on public.shelters(status);
create index if not exists idx_roads_status on public.roads(status);
create index if not exists idx_roads_is_bridge on public.roads(is_bridge) where is_bridge = true;
create index if not exists idx_optimization_runs_created_at on public.optimization_runs(created_at desc);

create index if not exists idx_evac_assign_run_id on public.evacuation_assignments(run_id);
create index if not exists idx_evac_assign_village_id on public.evacuation_assignments(village_id);
create index if not exists idx_evac_assign_shelter_id on public.evacuation_assignments(shelter_id);

create index if not exists idx_relief_inventory_shelter_id on public.relief_inventory(shelter_id);
create index if not exists idx_relief_inventory_item_key on public.relief_inventory(item_key);

create index if not exists idx_disaster_events_active_created on public.disaster_events(active, created_at desc);
create index if not exists idx_disaster_events_road_id on public.disaster_events(road_id) where road_id is not null;
create index if not exists idx_disaster_events_village_id on public.disaster_events(village_id) where village_id is not null;
create index if not exists idx_disaster_events_shelter_id on public.disaster_events(shelter_id) where shelter_id is not null;

-- =============================================================================
-- Row Level Security (RLS)
-- Public read for demonstration dashboard; all writes require authenticated
-- coordinator role OR server-side FastAPI using SUPABASE_SERVICE_ROLE_KEY.
-- NEVER expose SUPABASE_SERVICE_ROLE_KEY in frontend code.
-- =============================================================================

alter table public.villages enable row level security;
alter table public.shelters enable row level security;
alter table public.roads enable row level security;
alter table public.optimization_runs enable row level security;
alter table public.evacuation_assignments enable row level security;
alter table public.relief_inventory enable row level security;
alter table public.disaster_events enable row level security;

-- Read policies (public demonstration data)
drop policy if exists "Public read villages" on public.villages;
create policy "Public read villages" on public.villages for select to anon, authenticated using (true);

drop policy if exists "Public read shelters" on public.shelters;
create policy "Public read shelters" on public.shelters for select to anon, authenticated using (true);

drop policy if exists "Public read roads" on public.roads;
create policy "Public read roads" on public.roads for select to anon, authenticated using (true);

drop policy if exists "Public read optimization_runs" on public.optimization_runs;
create policy "Public read optimization_runs" on public.optimization_runs for select to anon, authenticated using (true);

drop policy if exists "Public read evacuation_assignments" on public.evacuation_assignments;
create policy "Public read evacuation_assignments" on public.evacuation_assignments for select to anon, authenticated using (true);

drop policy if exists "Public read relief_inventory" on public.relief_inventory;
create policy "Public read relief_inventory" on public.relief_inventory for select to anon, authenticated using (true);

drop policy if exists "Public read disaster_events" on public.disaster_events;
create policy "Public read disaster_events" on public.disaster_events for select to anon, authenticated using (true);

-- Authenticated write policies (server-side service_role bypasses RLS securely)
drop policy if exists "Authenticated manage villages" on public.villages;
create policy "Authenticated manage villages" on public.villages for all to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Authenticated manage shelters" on public.shelters;
create policy "Authenticated manage shelters" on public.shelters for all to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Authenticated manage roads" on public.roads;
create policy "Authenticated manage roads" on public.roads for all to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Authenticated insert optimization_runs" on public.optimization_runs;
create policy "Authenticated insert optimization_runs" on public.optimization_runs for insert to authenticated
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Authenticated insert evacuation_assignments" on public.evacuation_assignments;
create policy "Authenticated insert evacuation_assignments" on public.evacuation_assignments for insert to authenticated
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Authenticated manage relief_inventory" on public.relief_inventory;
create policy "Authenticated manage relief_inventory" on public.relief_inventory for all to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Authenticated manage disaster_events" on public.disaster_events;
create policy "Authenticated manage disaster_events" on public.disaster_events for all to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');
