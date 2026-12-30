-- CycloneGuard Supabase PostgreSQL Schema (Mangaluru Demo)
-- Run this SQL in your Supabase SQL Editor when ready to persist scenarios & plans.

create extension if not exists pgcrypto;

-- 1. Vulnerable coastal villages
create table if not exists public.villages (
  id text primary key,
  name text not null,
  zone text not null,
  lat double precision not null,
  lng double precision not null,
  population integer not null check (population >= 0),
  evac_target integer not null check (evac_target >= 0),
  vulnerable_share double precision not null check (vulnerable_share between 0 and 1),
  vulnerability text not null check (vulnerability in ('critical', 'high', 'moderate')),
  elevation_m double precision not null,
  surge_risk_m double precision not null,
  notes text default '',
  created_at timestamptz not null default now()
);

-- 2. Elevated inland shelters
create table if not exists public.shelters (
  id text primary key,
  name text not null,
  type text not null,
  lat double precision not null,
  lng double precision not null,
  capacity integer not null check (capacity > 0),
  current_occupancy integer not null default 0 check (current_occupancy >= 0),
  elevation_m double precision not null,
  has_medical boolean not null default false,
  has_generator boolean not null default false,
  has_water_plant boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Road network segments
create table if not exists public.road_segments (
  id text primary key,
  name text not null,
  from_node text not null,
  to_node text not null,
  distance_km double precision not null check (distance_km > 0),
  travel_min double precision not null check (travel_min > 0),
  risk_level text not null check (risk_level in ('low', 'medium', 'high')),
  is_bridge boolean not null default false,
  coords jsonb not null,
  created_at timestamptz not null default now()
);

-- 4. Saved disaster simulation runs / optimization snapshots
create table if not exists public.evacuation_runs (
  id uuid primary key default gen_random_uuid(),
  scenario_name text not null,
  solver_used text not null,
  demand_multiplier double precision not null default 1.0,
  closed_road_ids jsonb not null default '[]'::jsonb,
  flooded_road_ids jsonb not null default '[]'::jsonb,
  total_evac_target integer not null,
  total_assigned integer not null,
  total_unassigned integer not null,
  avg_travel_min double precision not null,
  assignments jsonb not null default '[]'::jsonb,
  relief_summary jsonb,
  created_at timestamptz not null default now()
);

-- Row Level Security (public read for demo reference tables; anon insert allowed on runs)
alter table public.villages enable row level security;
alter table public.shelters enable row level security;
alter table public.road_segments enable row level security;
alter table public.evacuation_runs enable row level security;

drop policy if exists "Public read villages" on public.villages;
create policy "Public read villages" on public.villages for select using (true);

drop policy if exists "Public read shelters" on public.shelters;
create policy "Public read shelters" on public.shelters for select using (true);

drop policy if exists "Public read road_segments" on public.road_segments;
create policy "Public read road_segments" on public.road_segments for select using (true);

drop policy if exists "Public read evacuation_runs" on public.evacuation_runs;
create policy "Public read evacuation_runs" on public.evacuation_runs for select using (true);

drop policy if exists "Demo insert evacuation_runs" on public.evacuation_runs;
create policy "Demo insert evacuation_runs" on public.evacuation_runs for insert with check (true);
-- NOTE: For production deployments, restrict inserts to authenticated coordinators (`auth.role() = 'authenticated'`).

-- Seed core Mangaluru demo data (idempotent)
insert into public.villages (id, name, zone, lat, lng, population, evac_target, vulnerable_share, vulnerability, elevation_m, surge_risk_m, notes) values
  ('v-bengre', 'Kasba Bengre', 'Central Estuary', 12.8782, 74.8235, 1450, 1050, 0.34, 'critical', 2.4, 3.1, 'Narrow sandbar peninsula between Arabian Sea and Gurupura river.'),
  ('v-tannirbhavi', 'Tannirbhavi', 'Central Estuary', 12.8935, 74.8148, 1180, 820, 0.31, 'critical', 2.8, 2.9, 'Exposed coastal belt relying on ferry or Panambur beach road.'),
  ('v-ullal', 'Ullal', 'South Coast', 12.8058, 74.8442, 3400, 1150, 0.28, 'high', 4.1, 2.5, 'Dense coastal town south of Netravati estuary; bridge chokepoint.'),
  ('v-someshwara', 'Someshwara', 'South Coast', 12.7850, 74.8548, 1620, 680, 0.26, 'high', 5.0, 2.3, 'High wave overtopping risk along rocky coastal stretch.'),
  ('v-bolar', 'Bolar & Hoige Bazar', 'Netravati Riverfront', 12.8565, 74.8325, 1950, 740, 0.30, 'high', 3.5, 2.2, 'Low-lying riverfront fishing settlement vulnerable to backwater flooding.'),
  ('v-panambur', 'Panambur', 'North Port Margin', 12.9565, 74.8052, 2100, 780, 0.25, 'high', 4.6, 2.4, 'Beachfront settlement adjacent to NMPA corridor and Kuloor bridge.'),
  ('v-surathkal', 'Surathkal', 'North Coast', 13.0068, 74.7943, 2650, 640, 0.22, 'moderate', 7.2, 1.8, 'Northern coastal town with quick inland access to elevated campus.'),
  ('v-sasihithlu', 'Sasihithlu', 'North Estuary', 13.0630, 74.7778, 980, 520, 0.33, 'high', 2.9, 2.6, 'Estuary sandbar village north of Surathkal.'),
  ('v-jeppinamogaru', 'Jeppinamogaru', 'Netravati Floodplain', 12.8435, 74.8635, 1820, 460, 0.24, 'moderate', 6.4, 1.5, 'Low-lying Netravati north bank prone to waterlogging.'),
  ('v-mulki', 'Mulki', 'North Estuary', 13.0906, 74.7928, 1750, 410, 0.23, 'moderate', 5.8, 1.7, 'Shambhavi estuary town needing river-margin evacuation.')
on conflict (id) do nothing;

insert into public.shelters (id, name, type, lat, lng, capacity, current_occupancy, elevation_m, has_medical, has_generator, has_water_plant) values
  ('s-kankanady', 'Kankanady Town Hall', 'Civic Shelter', 12.8698, 74.8636, 1250, 80, 26, true, true, true),
  ('s-kadri', 'Kadri Hill Relief Complex', 'Multi-Purpose Hall', 12.8886, 74.8555, 1350, 110, 42, true, true, true),
  ('s-bondel', 'Bondel Indoor Stadium', 'Stadium Hub', 12.9278, 74.8722, 1200, 60, 51, true, true, false),
  ('s-konaje', 'Mangaluru Univ. (Konaje)', 'University Campus', 12.8156, 74.9255, 1600, 90, 88, true, true, true),
  ('s-deralakatte', 'Deralakatte Medical Hub', 'Medical Shelter', 12.8172, 74.8895, 1100, 120, 72, true, true, true),
  ('s-vamanjoor', 'Vamanjoor Campus Shelter', 'College Campus', 12.9055, 74.8992, 1000, 40, 64, false, true, true),
  ('s-kavoor', 'Kavoor Govt. College', 'School Complex', 12.9395, 74.8470, 950, 55, 34, false, true, false),
  ('s-nitk', 'NITK Elevated Relief Hall', 'University Campus', 13.0125, 74.8085, 1350, 70, 24, true, true, true)
on conflict (id) do nothing;
