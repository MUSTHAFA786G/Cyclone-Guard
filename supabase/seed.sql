-- =============================================================================
-- CycloneGuard — Mangaluru Demonstration Seed Data (Idempotent)
-- Fictional/demo emergency planning values; not official IMD/KSNDMC alerts.
-- =============================================================================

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

insert into public.shelters (id, name, type, lat, lng, capacity, current_occupancy, elevation_m, has_medical, has_generator, has_water_plant, status) values
  ('s-kankanady', 'Kankanady Town Hall', 'Civic Shelter', 12.8698, 74.8636, 1250, 80, 26, true, true, true, 'open'),
  ('s-kadri', 'Kadri Hill Relief Complex', 'Multi-Purpose Hall', 12.8886, 74.8555, 1350, 110, 42, true, true, true, 'open'),
  ('s-bondel', 'Bondel Indoor Stadium', 'Stadium Hub', 12.9278, 74.8722, 1200, 60, 51, true, true, false, 'open'),
  ('s-konaje', 'Mangaluru Univ. (Konaje)', 'University Campus', 12.8156, 74.9255, 1600, 90, 88, true, true, true, 'open'),
  ('s-deralakatte', 'Deralakatte Medical Hub', 'Medical Shelter', 12.8172, 74.8895, 1100, 120, 72, true, true, true, 'open'),
  ('s-vamanjoor', 'Vamanjoor Campus Shelter', 'College Campus', 12.9055, 74.8992, 1000, 40, 64, false, true, true, 'open'),
  ('s-kavoor', 'Kavoor Govt. College', 'School Complex', 12.9395, 74.8470, 950, 55, 34, false, true, false, 'open'),
  ('s-nitk', 'NITK Elevated Relief Hall', 'University Campus', 13.0125, 74.8085, 1350, 70, 24, true, true, true, 'open')
on conflict (id) do nothing;

insert into public.roads (id, name, from_node, to_node, distance_km, travel_min, risk_level, is_bridge, status, coords) values
  ('r-netravati-bridge', 'NH-66 Netravati Bridge', 'j-thokkottu', 'v-jeppinamogaru', 3.4, 8, 'high', true, 'open', '[[12.8155,74.8595],[12.828,74.8588],[12.8435,74.8635]]'::jsonb),
  ('r-ullal-thokkottu', 'Ullal–Thokkottu Link', 'v-ullal', 'j-thokkottu', 2.1, 6, 'medium', false, 'open', '[[12.8058,74.8442],[12.8105,74.852],[12.8155,74.8595]]'::jsonb),
  ('r-someshwara-ullal', 'Someshwara–Ullal Coastal Rd', 'v-someshwara', 'v-ullal', 2.8, 8, 'high', false, 'open', '[[12.785,74.8548],[12.796,74.8485],[12.8058,74.8442]]'::jsonb),
  ('r-someshwara-deralakatte', 'Someshwara–Deralakatte Inland Rd', 'v-someshwara', 's-deralakatte', 5.6, 14, 'low', false, 'open', '[[12.785,74.8548],[12.798,74.873],[12.8172,74.8895]]'::jsonb),
  ('r-thokkottu-deralakatte', 'Thokkottu–Deralakatte Corridor', 'j-thokkottu', 's-deralakatte', 3.5, 9, 'low', false, 'open', '[[12.8155,74.8595],[12.8145,74.875],[12.8172,74.8895]]'::jsonb),
  ('r-deralakatte-konaje', 'Deralakatte–Konaje Plateau Rd', 's-deralakatte', 's-konaje', 4.0, 9, 'low', false, 'open', '[[12.8172,74.8895],[12.815,74.908],[12.8156,74.9255]]'::jsonb),
  ('r-bengre-tannirbhavi', 'Bengre–Tannirbhavi Peninsula Rd', 'v-bengre', 'v-tannirbhavi', 2.2, 7, 'high', false, 'open', '[[12.8782,74.8235],[12.886,74.819],[12.8935,74.8148]]'::jsonb),
  ('r-bengre-ferry', 'Bengre–Sultan Battery Crossing', 'v-bengre', 'j-sultanbattery', 1.3, 12, 'high', true, 'open', '[[12.8782,74.8235],[12.882,74.8268],[12.8855,74.8295]]'::jsonb),
  ('r-kuloor-bridge', 'Kuloor (Gurupura) Bridge', 'v-panambur', 'j-kuloor', 4.0, 10, 'high', true, 'open', '[[12.9565,74.8052],[12.942,74.8165],[12.9285,74.8255]]'::jsonb),
  ('r-tannirbhavi-panambur', 'Tannirbhavi–Panambur Beach Rd', 'v-tannirbhavi', 'v-panambur', 7.4, 18, 'high', false, 'open', '[[12.8935,74.8148],[12.918,74.8085],[12.939,74.8058],[12.9565,74.8052]]'::jsonb),
  ('r-surathkal-nitk', 'Surathkal–NITK Campus Rd', 'v-surathkal', 's-nitk', 1.9, 5, 'low', false, 'open', '[[13.0068,74.7943],[13.0095,74.8015],[13.0125,74.8085]]'::jsonb)
on conflict (id) do nothing;

insert into public.relief_inventory (shelter_id, item_key, item_label, unit, stock_quantity, required_quantity) values
  ('s-kankanady', 'water_liters', 'Potable Water', 'L', 14000, 12000),
  ('s-kankanady', 'food_meals', 'Ready-to-Eat Meals', 'meals', 9000, 8000),
  ('s-kadri', 'water_liters', 'Potable Water', 'L', 15000, 13200),
  ('s-kadri', 'medical_kits', 'ORS & Basic Med Kits', 'kits', 250, 210),
  ('s-bondel', 'water_liters', 'Potable Water', 'L', 11000, 11800),
  ('s-konaje', 'water_liters', 'Potable Water', 'L', 18000, 15000),
  ('s-deralakatte', 'medical_kits', 'ORS & Basic Med Kits', 'kits', 300, 190),
  ('s-nitk', 'food_meals', 'Ready-to-Eat Meals', 'meals', 10500, 9200)
on conflict (shelter_id, item_key) do nothing;

insert into public.disaster_events (event_type, severity, title, description, village_id, road_id, active)
select 'cyclone_advisory', 'critical', 'Cyclone Karavali (Demo) Landfall Watch',
       'Simulated VSCS approaching Mangaluru coast with peak winds 135 km/h and 2.8m surge risk.',
       'v-bengre', null, true
where not exists (
  select 1 from public.disaster_events where title = 'Cyclone Karavali (Demo) Landfall Watch'
);

insert into public.disaster_events (event_type, severity, title, description, road_id, active)
select 'evacuation_alert', 'warning', 'Bridge Wind-Gust Advisory: NH-66 Netravati',
       'Demo pre-positioning advisory for high-profile vehicles ahead of storm surge.',
       'r-netravati-bridge', true
where not exists (
  select 1 from public.disaster_events where title = 'Bridge Wind-Gust Advisory: NH-66 Netravati'
);
