import type {
  OptimizationPlan,
  RegionPayload,
  ReliefReport,
  RoadSegment,
} from './types'

/** Deterministic Mangaluru fallback dataset so the UI works even if the backend is offline. */
export const FALLBACK_REGION: RegionPayload = {
  meta: {
    name: 'Mangaluru Coastal Belt, Karnataka',
    center: [12.9141, 74.856],
    zoom: 11,
    cyclone_name: 'Cyclone Karavali (Demo)',
    category: 'Very Severe Cyclonic Storm (Demo)',
    wind_kmh: 135,
    pressure_hpa: 968,
    landfall_eta_hours: 9.5,
    storm_surge_m: 2.8,
    advisory_note:
      'Demonstration scenario data for hackathon evaluation. Not an official IMD/KSNDMC alert.',
  },
  cyclone_track: [
    { label: 'T-12h', lat: 12.18, lng: 73.55, wind_kmh: 110, radius_km: 48 },
    { label: 'T-6h', lat: 12.48, lng: 74.02, wind_kmh: 122, radius_km: 42 },
    { label: 'Now', lat: 12.74, lng: 74.41, wind_kmh: 135, radius_km: 36 },
    { label: 'T+6h', lat: 12.9, lng: 74.74, wind_kmh: 145, radius_km: 32 },
    { label: 'Landfall ~T+9.5h', lat: 12.99, lng: 74.89, wind_kmh: 128, radius_km: 28 },
    { label: 'T+15h', lat: 13.18, lng: 75.22, wind_kmh: 92, radius_km: 35 },
  ],
  hazard_zones: [
    {
      id: 'hz-bengre',
      name: 'Bengre–Tannirbhavi Sandbar Surge Zone',
      severity: 'critical',
      coords: [
        [12.912, 74.802],
        [12.912, 74.828],
        [12.865, 74.835],
        [12.862, 74.812],
      ],
    },
    {
      id: 'hz-ullal',
      name: 'Ullal–Someshwara Coastal Surge Zone',
      severity: 'high',
      coords: [
        [12.838, 74.828],
        [12.838, 74.858],
        [12.77, 74.868],
        [12.77, 74.84],
      ],
    },
    {
      id: 'hz-panambur',
      name: 'Panambur–Surathkal Shore Belt',
      severity: 'high',
      coords: [
        [13.025, 74.776],
        [13.025, 74.806],
        [12.93, 74.82],
        [12.93, 74.792],
      ],
    },
  ],
  villages: [
    {
      id: 'v-bengre',
      name: 'Kasba Bengre',
      zone: 'Central Estuary',
      lat: 12.8782,
      lng: 74.8235,
      population: 1450,
      evac_target: 1050,
      vulnerable_share: 0.34,
      vulnerability: 'critical',
      elevation_m: 2.4,
      surge_risk_m: 3.1,
      notes: 'Narrow sandbar peninsula between Arabian Sea and Gurupura river.',
    },
    {
      id: 'v-tannirbhavi',
      name: 'Tannirbhavi',
      zone: 'Central Estuary',
      lat: 12.8935,
      lng: 74.8148,
      population: 1180,
      evac_target: 820,
      vulnerable_share: 0.31,
      vulnerability: 'critical',
      elevation_m: 2.8,
      surge_risk_m: 2.9,
      notes: 'Exposed coastal belt relying on ferry or Panambur beach road.',
    },
    {
      id: 'v-ullal',
      name: 'Ullal',
      zone: 'South Coast',
      lat: 12.8058,
      lng: 74.8442,
      population: 3400,
      evac_target: 1150,
      vulnerable_share: 0.28,
      vulnerability: 'high',
      elevation_m: 4.1,
      surge_risk_m: 2.5,
      notes: 'Dense coastal town south of Netravati estuary; bridge chokepoint.',
    },
    {
      id: 'v-someshwara',
      name: 'Someshwara',
      zone: 'South Coast',
      lat: 12.785,
      lng: 74.8548,
      population: 1620,
      evac_target: 680,
      vulnerable_share: 0.26,
      vulnerability: 'high',
      elevation_m: 5.0,
      surge_risk_m: 2.3,
      notes: 'High wave overtopping risk along rocky coastal stretch.',
    },
    {
      id: 'v-bolar',
      name: 'Bolar & Hoige Bazar',
      zone: 'Netravati Riverfront',
      lat: 12.8565,
      lng: 74.8325,
      population: 1950,
      evac_target: 740,
      vulnerable_share: 0.3,
      vulnerability: 'high',
      elevation_m: 3.5,
      surge_risk_m: 2.2,
      notes: 'Low-lying riverfront fishing settlement vulnerable to backwater flooding.',
    },
    {
      id: 'v-panambur',
      name: 'Panambur',
      zone: 'North Port Margin',
      lat: 12.9565,
      lng: 74.8052,
      population: 2100,
      evac_target: 780,
      vulnerable_share: 0.25,
      vulnerability: 'high',
      elevation_m: 4.6,
      surge_risk_m: 2.4,
      notes: 'Beachfront settlement adjacent to NMPA corridor and Kuloor bridge.',
    },
    {
      id: 'v-surathkal',
      name: 'Surathkal',
      zone: 'North Coast',
      lat: 13.0068,
      lng: 74.7943,
      population: 2650,
      evac_target: 640,
      vulnerable_share: 0.22,
      vulnerability: 'moderate',
      elevation_m: 7.2,
      surge_risk_m: 1.8,
      notes: 'Northern coastal town with quick inland access to elevated campus.',
    },
    {
      id: 'v-sasihithlu',
      name: 'Sasihithlu',
      zone: 'North Estuary',
      lat: 13.063,
      lng: 74.7778,
      population: 980,
      evac_target: 520,
      vulnerable_share: 0.33,
      vulnerability: 'high',
      elevation_m: 2.9,
      surge_risk_m: 2.6,
      notes: 'Estuary sandbar village north of Surathkal.',
    },
    {
      id: 'v-jeppinamogaru',
      name: 'Jeppinamogaru',
      zone: 'Netravati Floodplain',
      lat: 12.8435,
      lng: 74.8635,
      population: 1820,
      evac_target: 460,
      vulnerable_share: 0.24,
      vulnerability: 'moderate',
      elevation_m: 6.4,
      surge_risk_m: 1.5,
      notes: 'Low-lying Netravati north bank prone to waterlogging.',
    },
    {
      id: 'v-mulki',
      name: 'Mulki',
      zone: 'North Estuary',
      lat: 13.0906,
      lng: 74.7928,
      population: 1750,
      evac_target: 410,
      vulnerable_share: 0.23,
      vulnerability: 'moderate',
      elevation_m: 5.8,
      surge_risk_m: 1.7,
      notes: 'Shambhavi estuary town needing river-margin evacuation.',
    },
  ],
  shelters: [
    {
      id: 's-kankanady',
      name: 'Kankanady Town Hall',
      type: 'Civic Shelter',
      lat: 12.8698,
      lng: 74.8636,
      capacity: 1250,
      current_occupancy: 80,
      elevation_m: 26,
      has_medical: true,
      has_generator: true,
      has_water_plant: true,
    },
    {
      id: 's-kadri',
      name: 'Kadri Hill Relief Complex',
      type: 'Multi-Purpose Hall',
      lat: 12.8886,
      lng: 74.8555,
      capacity: 1350,
      current_occupancy: 110,
      elevation_m: 42,
      has_medical: true,
      has_generator: true,
      has_water_plant: true,
    },
    {
      id: 's-bondel',
      name: 'Bondel Indoor Stadium',
      type: 'Stadium Hub',
      lat: 12.9278,
      lng: 74.8722,
      capacity: 1200,
      current_occupancy: 60,
      elevation_m: 51,
      has_medical: true,
      has_generator: true,
      has_water_plant: false,
    },
    {
      id: 's-konaje',
      name: 'Mangaluru Univ. (Konaje)',
      type: 'University Campus',
      lat: 12.8156,
      lng: 74.9255,
      capacity: 1600,
      current_occupancy: 90,
      elevation_m: 88,
      has_medical: true,
      has_generator: true,
      has_water_plant: true,
    },
    {
      id: 's-deralakatte',
      name: 'Deralakatte Medical Hub',
      type: 'Medical Shelter',
      lat: 12.8172,
      lng: 74.8895,
      capacity: 1100,
      current_occupancy: 120,
      elevation_m: 72,
      has_medical: true,
      has_generator: true,
      has_water_plant: true,
    },
    {
      id: 's-vamanjoor',
      name: 'Vamanjoor Campus Shelter',
      type: 'College Campus',
      lat: 12.9055,
      lng: 74.8992,
      capacity: 1000,
      current_occupancy: 40,
      elevation_m: 64,
      has_medical: false,
      has_generator: true,
      has_water_plant: true,
    },
    {
      id: 's-kavoor',
      name: 'Kavoor Govt. College',
      type: 'School Complex',
      lat: 12.9395,
      lng: 74.847,
      capacity: 950,
      current_occupancy: 55,
      elevation_m: 34,
      has_medical: false,
      has_generator: true,
      has_water_plant: false,
    },
    {
      id: 's-nitk',
      name: 'NITK Elevated Relief Hall',
      type: 'University Campus',
      lat: 13.0125,
      lng: 74.8085,
      capacity: 1350,
      current_occupancy: 70,
      elevation_m: 24,
      has_medical: true,
      has_generator: true,
      has_water_plant: true,
    },
  ],
  junctions: [
    { id: 'j-thokkottu', name: 'Thokkottu Junction', lat: 12.8155, lng: 74.8595 },
    { id: 'j-kuloor', name: 'Kuloor Junction', lat: 12.9285, lng: 74.8255 },
    { id: 'j-pumpwell', name: 'Pumpwell Circle', lat: 12.8682, lng: 74.8725 },
    { id: 'j-sultanbattery', name: 'Sultan Battery Crossing', lat: 12.8855, lng: 74.8295 },
    { id: 'j-kuntikana', name: 'Kuntikana Flyover', lat: 12.9052, lng: 74.8495 },
  ],
  roads: [
    {
      id: 'r-netravati-bridge',
      name: 'NH-66 Netravati Bridge',
      from: 'j-thokkottu',
      to: 'v-jeppinamogaru',
      distance_km: 3.4,
      travel_min: 8,
      risk_level: 'high',
      is_bridge: true,
      coords: [
        [12.8155, 74.8595],
        [12.828, 74.8588],
        [12.8435, 74.8635],
      ],
    },
    {
      id: 'r-ullal-thokkottu',
      name: 'Ullal–Thokkottu Link',
      from: 'v-ullal',
      to: 'j-thokkottu',
      distance_km: 2.1,
      travel_min: 6,
      risk_level: 'medium',
      is_bridge: false,
      coords: [
        [12.8058, 74.8442],
        [12.8105, 74.852],
        [12.8155, 74.8595],
      ],
    },
    {
      id: 'r-someshwara-ullal',
      name: 'Someshwara–Ullal Coastal Rd',
      from: 'v-someshwara',
      to: 'v-ullal',
      distance_km: 2.8,
      travel_min: 8,
      risk_level: 'high',
      is_bridge: false,
      coords: [
        [12.785, 74.8548],
        [12.796, 74.8485],
        [12.8058, 74.8442],
      ],
    },
    {
      id: 'r-someshwara-deralakatte',
      name: 'Someshwara–Deralakatte Inland Rd',
      from: 'v-someshwara',
      to: 's-deralakatte',
      distance_km: 5.6,
      travel_min: 14,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.785, 74.8548],
        [12.798, 74.873],
        [12.8172, 74.8895],
      ],
    },
    {
      id: 'r-thokkottu-deralakatte',
      name: 'Thokkottu–Deralakatte Corridor',
      from: 'j-thokkottu',
      to: 's-deralakatte',
      distance_km: 3.5,
      travel_min: 9,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8155, 74.8595],
        [12.8145, 74.875],
        [12.8172, 74.8895],
      ],
    },
    {
      id: 'r-deralakatte-konaje',
      name: 'Deralakatte–Konaje Plateau Rd',
      from: 's-deralakatte',
      to: 's-konaje',
      distance_km: 4.0,
      travel_min: 9,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8172, 74.8895],
        [12.815, 74.908],
        [12.8156, 74.9255],
      ],
    },
    {
      id: 'r-jeppina-pumpwell',
      name: 'Jeppinamogaru–Pumpwell NH-66',
      from: 'v-jeppinamogaru',
      to: 'j-pumpwell',
      distance_km: 3.1,
      travel_min: 7,
      risk_level: 'medium',
      is_bridge: false,
      coords: [
        [12.8435, 74.8635],
        [12.8565, 74.8685],
        [12.8682, 74.8725],
      ],
    },
    {
      id: 'r-jeppina-kankanady',
      name: 'Jeppinamogaru–Kankanady Rd',
      from: 'v-jeppinamogaru',
      to: 's-kankanady',
      distance_km: 3.2,
      travel_min: 8,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8435, 74.8635],
        [12.8568, 74.8632],
        [12.8698, 74.8636],
      ],
    },
    {
      id: 'r-pumpwell-kankanady',
      name: 'Pumpwell–Kankanady Link',
      from: 'j-pumpwell',
      to: 's-kankanady',
      distance_km: 1.2,
      travel_min: 4,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8682, 74.8725],
        [12.8698, 74.8636],
      ],
    },
    {
      id: 'r-bolar-kankanady',
      name: 'Bolar–Kankanady City Rd',
      from: 'v-bolar',
      to: 's-kankanady',
      distance_km: 3.8,
      travel_min: 10,
      risk_level: 'medium',
      is_bridge: false,
      coords: [
        [12.8565, 74.8325],
        [12.8635, 74.8475],
        [12.8698, 74.8636],
      ],
    },
    {
      id: 'r-bolar-sultanbattery',
      name: 'Bolar–Sultan Battery River Rd',
      from: 'v-bolar',
      to: 'j-sultanbattery',
      distance_km: 3.4,
      travel_min: 11,
      risk_level: 'high',
      is_bridge: false,
      coords: [
        [12.8565, 74.8325],
        [12.871, 74.831],
        [12.8855, 74.8295],
      ],
    },
    {
      id: 'r-bengre-tannirbhavi',
      name: 'Bengre–Tannirbhavi Peninsula Rd',
      from: 'v-bengre',
      to: 'v-tannirbhavi',
      distance_km: 2.2,
      travel_min: 7,
      risk_level: 'high',
      is_bridge: false,
      coords: [
        [12.8782, 74.8235],
        [12.886, 74.819],
        [12.8935, 74.8148],
      ],
    },
    {
      id: 'r-bengre-ferry',
      name: 'Bengre–Sultan Battery Crossing',
      from: 'v-bengre',
      to: 'j-sultanbattery',
      distance_km: 1.3,
      travel_min: 12,
      risk_level: 'high',
      is_bridge: true,
      coords: [
        [12.8782, 74.8235],
        [12.882, 74.8268],
        [12.8855, 74.8295],
      ],
    },
    {
      id: 'r-sultan-kadri',
      name: 'Sultan Battery–Kadri Rd',
      from: 'j-sultanbattery',
      to: 's-kadri',
      distance_km: 3.1,
      travel_min: 9,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8855, 74.8295],
        [12.8878, 74.843],
        [12.8886, 74.8555],
      ],
    },
    {
      id: 'r-tannirbhavi-panambur',
      name: 'Tannirbhavi–Panambur Beach Rd',
      from: 'v-tannirbhavi',
      to: 'v-panambur',
      distance_km: 7.4,
      travel_min: 18,
      risk_level: 'high',
      is_bridge: false,
      coords: [
        [12.8935, 74.8148],
        [12.918, 74.8085],
        [12.939, 74.8058],
        [12.9565, 74.8052],
      ],
    },
    {
      id: 'r-tannirbhavi-kuloor',
      name: 'Tannirbhavi–Kuloor Causeway',
      from: 'v-tannirbhavi',
      to: 'j-kuloor',
      distance_km: 4.5,
      travel_min: 13,
      risk_level: 'high',
      is_bridge: true,
      coords: [
        [12.8935, 74.8148],
        [12.913, 74.8195],
        [12.9285, 74.8255],
      ],
    },
    {
      id: 'r-kuloor-bridge',
      name: 'Kuloor (Gurupura) Bridge',
      from: 'v-panambur',
      to: 'j-kuloor',
      distance_km: 4.0,
      travel_min: 10,
      risk_level: 'high',
      is_bridge: true,
      coords: [
        [12.9565, 74.8052],
        [12.942, 74.8165],
        [12.9285, 74.8255],
      ],
    },
    {
      id: 'r-panambur-surathkal',
      name: 'NH-66 Panambur–Surathkal',
      from: 'v-panambur',
      to: 'v-surathkal',
      distance_km: 6.1,
      travel_min: 12,
      risk_level: 'medium',
      is_bridge: false,
      coords: [
        [12.9565, 74.8052],
        [12.9815, 74.7995],
        [13.0068, 74.7943],
      ],
    },
    {
      id: 'r-panambur-kavoor',
      name: 'Panambur–Kavoor Bypass',
      from: 'v-panambur',
      to: 's-kavoor',
      distance_km: 5.4,
      travel_min: 12,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9565, 74.8052],
        [12.9495, 74.826],
        [12.9395, 74.847],
      ],
    },
    {
      id: 'r-kuloor-kavoor',
      name: 'Kuloor–Kavoor Rd',
      from: 'j-kuloor',
      to: 's-kavoor',
      distance_km: 2.9,
      travel_min: 7,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9285, 74.8255],
        [12.9345, 74.8365],
        [12.9395, 74.847],
      ],
    },
    {
      id: 'r-kuloor-kuntikana',
      name: 'Kuloor–Kuntikana NH-66',
      from: 'j-kuloor',
      to: 'j-kuntikana',
      distance_km: 3.8,
      travel_min: 8,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9285, 74.8255],
        [12.9175, 74.8385],
        [12.9052, 74.8495],
      ],
    },
    {
      id: 'r-kuntikana-kadri',
      name: 'Kuntikana–Kadri Ridge Rd',
      from: 'j-kuntikana',
      to: 's-kadri',
      distance_km: 2.1,
      travel_min: 5,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9052, 74.8495],
        [12.8965, 74.8528],
        [12.8886, 74.8555],
      ],
    },
    {
      id: 'r-kavoor-bondel',
      name: 'Kavoor–Bondel Rd',
      from: 's-kavoor',
      to: 's-bondel',
      distance_km: 3.2,
      travel_min: 8,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9395, 74.847],
        [12.9338, 74.8602],
        [12.9278, 74.8722],
      ],
    },
    {
      id: 'r-kuntikana-bondel',
      name: 'Kuntikana–Bondel Arterial',
      from: 'j-kuntikana',
      to: 's-bondel',
      distance_km: 3.6,
      travel_min: 8,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9052, 74.8495],
        [12.9162, 74.8615],
        [12.9278, 74.8722],
      ],
    },
    {
      id: 'r-kadri-kankanady',
      name: 'Kadri–Kankanady Spine',
      from: 's-kadri',
      to: 's-kankanady',
      distance_km: 2.4,
      travel_min: 6,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8886, 74.8555],
        [12.8792, 74.8595],
        [12.8698, 74.8636],
      ],
    },
    {
      id: 'r-kadri-vamanjoor',
      name: 'Kadri–Vamanjoor East Corridor',
      from: 's-kadri',
      to: 's-vamanjoor',
      distance_km: 5.3,
      travel_min: 12,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8886, 74.8555],
        [12.898, 74.878],
        [12.9055, 74.8992],
      ],
    },
    {
      id: 'r-bondel-vamanjoor',
      name: 'Bondel–Vamanjoor Link',
      from: 's-bondel',
      to: 's-vamanjoor',
      distance_km: 4.1,
      travel_min: 10,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.9278, 74.8722],
        [12.9165, 74.886],
        [12.9055, 74.8992],
      ],
    },
    {
      id: 'r-pumpwell-deralakatte',
      name: 'Pumpwell–Deralakatte Bypass',
      from: 'j-pumpwell',
      to: 's-deralakatte',
      distance_km: 6.4,
      travel_min: 15,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [12.8682, 74.8725],
        [12.8425, 74.8825],
        [12.8172, 74.8895],
      ],
    },
    {
      id: 'r-surathkal-nitk',
      name: 'Surathkal–NITK Campus Rd',
      from: 'v-surathkal',
      to: 's-nitk',
      distance_km: 1.9,
      travel_min: 5,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [13.0068, 74.7943],
        [13.0095, 74.8015],
        [13.0125, 74.8085],
      ],
    },
    {
      id: 'r-nitk-kavoor',
      name: 'NITK–Kavoor Inland Rd',
      from: 's-nitk',
      to: 's-kavoor',
      distance_km: 9.8,
      travel_min: 21,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [13.0125, 74.8085],
        [12.976, 74.828],
        [12.9395, 74.847],
      ],
    },
    {
      id: 'r-sasihithlu-surathkal',
      name: 'Sasihithlu–Surathkal Coastal Rd',
      from: 'v-sasihithlu',
      to: 'v-surathkal',
      distance_km: 6.8,
      travel_min: 15,
      risk_level: 'medium',
      is_bridge: false,
      coords: [
        [13.063, 74.7778],
        [13.0345, 74.786],
        [13.0068, 74.7943],
      ],
    },
    {
      id: 'r-mulki-sasihithlu',
      name: 'Mulki–Sasihithlu Estuary Rd',
      from: 'v-mulki',
      to: 'v-sasihithlu',
      distance_km: 3.7,
      travel_min: 10,
      risk_level: 'medium',
      is_bridge: true,
      coords: [
        [13.0906, 74.7928],
        [13.077, 74.7848],
        [13.063, 74.7778],
      ],
    },
    {
      id: 'r-mulki-nitk',
      name: 'Mulki–NITK NH-66 Corridor',
      from: 'v-mulki',
      to: 's-nitk',
      distance_km: 9.4,
      travel_min: 19,
      risk_level: 'low',
      is_bridge: false,
      coords: [
        [13.0906, 74.7928],
        [13.052, 74.802],
        [13.0125, 74.8085],
      ],
    },
  ],
  scenarios: [
    {
      id: 'baseline',
      name: 'Pre-Landfall Advisory',
      description: 'All bridges open. Proactive evacuation from sandbars and low-lying coasts.',
      closed_road_ids: [],
      flooded_road_ids: [],
      demand_multiplier: 1.0,
    },
    {
      id: 'netravati_closure',
      name: 'Netravati Bridge Closed',
      description:
        'NH-66 Netravati Bridge closed due to storm-surge gusts. South coast reroutes inland to Deralakatte & Konaje.',
      closed_road_ids: ['r-netravati-bridge'],
      flooded_road_ids: ['r-someshwara-ullal', 'r-bolar-sultanbattery'],
      demand_multiplier: 1.1,
    },
    {
      id: 'kuloor_washout',
      name: 'Kuloor Bridge + Beach Rd Out',
      description: 'Gurupura flooding closes Kuloor Bridge and Tannirbhavi Beach Road.',
      closed_road_ids: ['r-kuloor-bridge', 'r-tannirbhavi-panambur'],
      flooded_road_ids: ['r-bengre-tannirbhavi', 'r-tannirbhavi-kuloor'],
      demand_multiplier: 1.15,
    },
    {
      id: 'dual_bridge_crisis',
      name: 'Dual-Bridge Crisis (Severe)',
      description: 'Both Netravati and Kuloor Bridges offline with Bengre ferry suspended.',
      closed_road_ids: ['r-netravati-bridge', 'r-kuloor-bridge', 'r-bengre-ferry'],
      flooded_road_ids: [
        'r-tannirbhavi-panambur',
        'r-bolar-sultanbattery',
        'r-mulki-sasihithlu',
      ],
      demand_multiplier: 1.25,
    },
  ],
}

const RISK_PENALTY = { low: 0, medium: 3.5, high: 9 }

/** Client-side greedy Dijkstra fallback so map routing stays live even if FastAPI stops. */
export function runClientFallbackOptimize(
  region: RegionPayload,
  closedIds: string[],
  floodedIds: string[],
  demandMultiplier: number,
  riskWeight: number,
  capacityOverrides: Record<string, number> = {},
): OptimizationPlan {
  const t0 = performance.now()
  const closed = new Set(closedIds)
  const flooded = new Set(floodedIds)
  const nodeCoords: Record<string, [number, number]> = {}
  const nodeNames: Record<string, string> = {}
  for (const v of region.villages) {
    nodeCoords[v.id] = [v.lat, v.lng]
    nodeNames[v.id] = v.name
  }
  for (const s of region.shelters) {
    nodeCoords[s.id] = [s.lat, s.lng]
    nodeNames[s.id] = s.name
  }
  for (const j of region.junctions) {
    nodeCoords[j.id] = [j.lat, j.lng]
    nodeNames[j.id] = j.name
  }

  const adj: Record<
    string,
    { to: string; weight: number; road: RoadSegment; effTime: number; risk: number; isFlooded: boolean }[]
  > = {}
  for (const r of region.roads) {
    if (closed.has(r.id)) continue
    const isFlooded = flooded.has(r.id)
    const effTime = r.travel_min * (isFlooded ? 1.85 : 1)
    const risk = RISK_PENALTY[r.risk_level] + (isFlooded ? 10 : 0)
    const w = effTime + riskWeight * risk
    ;(adj[r.from] ??= []).push({ to: r.to, weight: w, road: r, effTime, risk, isFlooded })
    ;(adj[r.to] ??= []).push({ to: r.from, weight: w, road: r, effTime, risk, isFlooded })
  }

  const dijkstra = (start: string, end: string) => {
    const dist: Record<string, number> = { [start]: 0 }
    const prev: Record<string, { node: string; edge: (typeof adj)[string][number] } | null> = {
      [start]: null,
    }
    const visited = new Set<string>()
    while (true) {
      let cur: string | null = null
      let best = Infinity
      for (const [k, d] of Object.entries(dist)) {
        if (!visited.has(k) && d < best) {
          best = d
          cur = k
        }
      }
      if (!cur || cur === end) break
      visited.add(cur)
      for (const edge of adj[cur] ?? []) {
        const nd = best + edge.weight
        if (nd < (dist[edge.to] ?? Infinity)) {
          dist[edge.to] = nd
          prev[edge.to] = { node: cur, edge }
        }
      }
    }
    if (dist[end] === undefined) return null
    const edges: (typeof adj)[string][number][] = []
    const nodes: string[] = [end]
    let c = end
    while (prev[c]) {
      edges.push(prev[c]!.edge)
      c = prev[c]!.node
      nodes.push(c)
    }
    edges.reverse()
    nodes.reverse()
    const polyline: [number, number][] = []
    for (let i = 0; i < edges.length; i++) {
      const seg = edges[i].road.coords
      const uPt = nodeCoords[nodes[i]]
      const ds = (seg[0][0] - uPt[0]) ** 2 + (seg[0][1] - uPt[1]) ** 2
      const de = (seg[seg.length - 1][0] - uPt[0]) ** 2 + (seg[seg.length - 1][1] - uPt[1]) ** 2
      const ord = ds <= de ? seg : [...seg].reverse()
      polyline.push(...(polyline.length ? ord.slice(1) : ord))
    }
    return {
      nodes,
      polyline,
      roadIds: edges.map((e) => e.road.id),
      roadNames: edges.map((e) => e.road.name),
      distanceKm: edges.reduce((s, e) => s + e.road.distance_km, 0),
      travelMin: edges.reduce((s, e) => s + e.effTime, 0),
      riskScore: edges.reduce((s, e) => s + e.risk, 0),
      cost: dist[end],
      usesFlooded: edges.some((e) => e.isFlooded),
    }
  }

  const remCap: Record<string, number> = {}
  const incoming: Record<string, number> = {}
  const vulnIn: Record<string, number> = {}
  const sources: Record<string, { village_id: string; village_name: string; count: number }[]> = {}
  for (const s of region.shelters) {
    const cap = capacityOverrides[s.id] ?? s.capacity
    remCap[s.id] = Math.max(0, cap - s.current_occupancy)
    incoming[s.id] = 0
    vulnIn[s.id] = 0
    sources[s.id] = []
  }

  const sortedVillages = [...region.villages].sort(
    (a, b) => b.evac_target - a.evac_target,
  )
  const assignments: OptimizationPlan['assignments'] = []
  const unserved: OptimizationPlan['unserved_villages'] = []
  const warnings: string[] = []
  const usedRoads = new Set<string>()
  let totalTarget = 0
  let totalAssigned = 0
  let weightedTime = 0
  let maxTime = 0
  let totalPersonKm = 0
  let weightedRisk = 0

  for (const v of sortedVillages) {
    let need = Math.round(v.evac_target * demandMultiplier)
    totalTarget += need
    const cands = region.shelters
      .map((s) => ({ shelter: s, path: dijkstra(v.id, s.id) }))
      .filter((c) => c.path !== null)
      .sort((a, b) => a.path!.cost - b.path!.cost)

    for (const c of cands) {
      if (need <= 0) break
      const avail = remCap[c.shelter.id]
      if (avail <= 0) continue
      const take = Math.min(need, avail)
      remCap[c.shelter.id] -= take
      incoming[c.shelter.id] += take
      vulnIn[c.shelter.id] += Math.round(take * v.vulnerable_share)
      sources[c.shelter.id].push({ village_id: v.id, village_name: v.name, count: take })
      need -= take
      totalAssigned += take
      weightedTime += take * c.path!.travelMin
      maxTime = Math.max(maxTime, c.path!.travelMin)
      totalPersonKm += take * c.path!.distanceKm
      weightedRisk += take * c.path!.riskScore
      c.path!.roadIds.forEach((id) => usedRoads.add(id))
      if (c.path!.usesFlooded) {
        warnings.push(`${v.name} → ${c.shelter.name} traverses a flooded road segment.`)
      }
      assignments.push({
        id: `${v.id}_to_${c.shelter.id}`,
        village_id: v.id,
        village_name: v.name,
        shelter_id: c.shelter.id,
        shelter_name: c.shelter.name,
        evacuees: take,
        distance_km: Number(c.path!.distanceKm.toFixed(2)),
        travel_min: Number(c.path!.travelMin.toFixed(1)),
        risk_score: Number(c.path!.riskScore.toFixed(1)),
        uses_flooded: c.path!.usesFlooded,
        road_ids: c.path!.roadIds,
        road_names: c.path!.roadNames,
        route_nodes: c.path!.nodes.map((n) => nodeNames[n] ?? n),
        polyline: c.path!.polyline,
        vulnerability: v.vulnerability,
      })
    }
    if (need > 0) {
      const reason =
        cands.length === 0
          ? 'No open road path to any shelter (isolated by closures)'
          : 'Insufficient remaining inland shelter capacity'
      unserved.push({ village_id: v.id, village_name: v.name, unassigned: need, reason })
      warnings.push(`${v.name}: ${need} evacuees unassigned — ${reason}.`)
    }
  }

  const totalTravelCost = Number((weightedTime + riskWeight * weightedRisk).toFixed(1))

  return {
    solver_used: 'browser_fallback_greedy',
    ortools_available: false,
    total_evac_target: totalTarget,
    total_assigned: totalAssigned,
    total_unassigned: totalTarget - totalAssigned,
    coverage_pct: totalTarget > 0 ? Number(((totalAssigned / totalTarget) * 100).toFixed(1)) : 100,
    avg_travel_min: totalAssigned > 0 ? Number((weightedTime / totalAssigned).toFixed(1)) : 0,
    max_travel_min: Number(maxTime.toFixed(1)),
    total_person_km: Number(totalPersonKm.toFixed(1)),
    total_travel_cost: totalTravelCost,
    avg_risk_score: totalAssigned > 0 ? Number((weightedRisk / totalAssigned).toFixed(1)) : 0,
    active_routes: assignments.length,
    unique_roads_used: usedRoads.size,
    closed_road_ids: [...closed],
    flooded_road_ids: [...flooded],
    assignments,
    unserved_villages: unserved,
    shelter_utilization: region.shelters.map((s) => {
      const cap = capacityOverrides[s.id] ?? s.capacity
      const inc = incoming[s.id]
      const occ = s.current_occupancy + inc
      return {
        shelter_id: s.id,
        shelter_name: s.name,
        capacity: cap,
        baseline_occupancy: s.current_occupancy,
        assigned_incoming: inc,
        total_occupancy: occ,
        available_remaining: Math.max(0, cap - occ),
        utilization_pct: cap > 0 ? Number(((occ / cap) * 100).toFixed(1)) : 0,
        vulnerable_evacuees: vulnIn[s.id],
        sources: sources[s.id],
        overloaded: occ > cap,
      }
    }),
    warnings: [...new Set(warnings)],
    compute_time_ms: Number((performance.now() - t0).toFixed(1)),
  }
}

export function runClientFallbackRelief(
  plan: OptimizationPlan,
  durationDays = 3,
  bufferPct = 15,
): ReliefReport {
  const mult = 1 + bufferPct / 100
  const totals: Record<string, number> = {
    water_liters: 0,
    food_meals: 0,
    medical_kits: 0,
    hygiene_kits: 0,
    blankets: 0,
    tarpaulins: 0,
    vulnerable_care_kits: 0,
    generator_fuel_l: 0,
  }
  const per_shelter = plan.shelter_utilization
    .filter((s) => s.assigned_incoming > 0)
    .map((s) => {
      const p = s.total_occupancy
      const row = {
        shelter_id: s.shelter_id,
        shelter_name: s.shelter_name,
        evacuees: p,
        incoming: s.assigned_incoming,
        vulnerable: s.vulnerable_evacuees,
        water_liters: Math.ceil(p * 3 * durationDays * mult),
        food_meals: Math.ceil(p * 2 * durationDays * mult),
        medical_kits: Math.ceil(p * 0.15 * mult),
        hygiene_kits: Math.ceil(p * 0.25 * mult),
        blankets: Math.ceil(p * 1 * mult),
        tarpaulins: Math.ceil(p * 0.5 * mult),
        vulnerable_care_kits: Math.ceil(s.vulnerable_evacuees * mult),
        generator_fuel_l: Math.ceil(45 * durationDays * mult),
      }
      for (const k of Object.keys(totals)) {
        totals[k] += row[k as keyof typeof row] as number
      }
      return row
    })

  return {
    duration_days: durationDays,
    buffer_pct: bufferPct,
    active_shelters: per_shelter.length,
    total_people_served: per_shelter.reduce((s, r) => s + r.evacuees, 0),
    assigned_from_villages: plan.total_assigned,
    estimated_cost_inr:
      totals.water_liters * 8 +
      totals.food_meals * 55 +
      totals.medical_kits * 180 +
      totals.hygiene_kits * 220 +
      totals.blankets * 320 +
      totals.tarpaulins * 260 +
      totals.vulnerable_care_kits * 450 +
      totals.generator_fuel_l * 96,
    totals,
    summary_items: [
      { key: 'water_liters', label: 'Potable Water', unit: 'L', quantity: totals.water_liters },
      { key: 'food_meals', label: 'Ready-to-Eat Meals', unit: 'meals', quantity: totals.food_meals },
      { key: 'medical_kits', label: 'ORS & Basic Med Kits', unit: 'kits', quantity: totals.medical_kits },
      { key: 'hygiene_kits', label: 'Hygiene Kits', unit: 'kits', quantity: totals.hygiene_kits },
      { key: 'blankets', label: 'Thermal Blankets', unit: 'units', quantity: totals.blankets },
      { key: 'tarpaulins', label: 'Sleeping Mats / Tarps', unit: 'units', quantity: totals.tarpaulins },
      { key: 'vulnerable_care_kits', label: 'Elderly / Infant Care Packs', unit: 'packs', quantity: totals.vulnerable_care_kits },
      { key: 'generator_fuel_l', label: 'Backup Generator Fuel', unit: 'L', quantity: totals.generator_fuel_l },
    ],
    per_shelter,
    methodology_note:
      'Based on simplified Sphere humanitarian baseline standards (3 L drinking water/person/day, 2 meals/day) plus contingency buffer.',
  }
}
