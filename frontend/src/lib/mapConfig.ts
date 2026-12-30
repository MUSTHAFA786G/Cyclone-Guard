/**
 * Configurable Leaflet map & tile provider settings for CycloneGuard.
 *
 * Supported layers (persisted in sessionStorage for the current session):
 *   1. osm       — Standard Street Map (OpenStreetMap, NO API key required)
 *   2. terrain   — Terrain / Topographic (Esri World Topo, NO API key required — DEFAULT)
 *   3. satellite — Satellite Imagery (MapTiler when VITE_MAPTILER_KEY is set,
 *                  otherwise configurable URL or Esri World Imagery)
 *
 * On tile loading failure, maps display a clear warning and automatically fall
 * back to the Standard Street (osm) layer.
 *
 * Optional env vars (frontend/.env — never commit real keys):
 *   VITE_MAPTILER_KEY=
 *   VITE_GOOGLE_MAPS_API_KEY=
 *   VITE_MAP_TILE_URL=
 *   VITE_MAP_TERRAIN_TILE_URL=
 *   VITE_MAP_SATELLITE_TILE_URL=
 */

export type MapTileProviderId = 'osm' | 'terrain' | 'satellite'

export interface MapTileProvider {
  id: MapTileProviderId
  label: string
  shortLabel: string
  url: string
  attribution: string
  maxZoom: number
  maxNativeZoom: number
  isDark: boolean
  requiresKey?: boolean
  keyConfigured?: boolean
}

/** Mangaluru, Karnataka, India */
export const MAP_CENTER: [number, number] = [12.9141, 74.856]
export const MAP_DEFAULT_ZOOM = 11
export const MAP_DEFAULT_PROVIDER_ID: MapTileProviderId = 'terrain'

const STORAGE_KEY = 'cycloneguard.mapLayer.v4'

const MAPTILER_KEY = (import.meta.env.VITE_MAPTILER_KEY as string | undefined)?.trim() ?? ''
const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? ''

const DEFAULT_OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const DEFAULT_OSM_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'

// Esri World Topo Map: reliable, keyless, fast shaded-relief topographic terrain (no OpenTopoMap 429 drops)
const DEFAULT_TERRAIN_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'
const DEFAULT_TERRAIN_ATTR =
  'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, Intermap, USGS, FAO, NPS, NRCAN, GeoBase, IGN, Kadaster NL'

const DEFAULT_ESRI_SAT_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{x}/{y}'
const DEFAULT_ESRI_SAT_ATTR =
  'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community'

const SATELLITE_URL =
  (import.meta.env.VITE_MAP_SATELLITE_TILE_URL as string | undefined)?.trim() ||
  (MAPTILER_KEY
    ? `https://api.maptiler.com/maps/satellite/{z}/{x}/{y}.jpg?key=${MAPTILER_KEY}`
    : DEFAULT_ESRI_SAT_URL)

const SATELLITE_ATTR = MAPTILER_KEY
  ? '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">MapTiler</a> &copy; OpenStreetMap contributors'
  : DEFAULT_ESRI_SAT_ATTR

export const TILE_PROVIDERS: Record<MapTileProviderId, MapTileProvider> = {
  osm: {
    id: 'osm',
    label: 'Standard Street (OSM)',
    shortLabel: 'Street',
    url: (import.meta.env.VITE_MAP_TILE_URL as string | undefined)?.trim() || DEFAULT_OSM_URL,
    attribution:
      (import.meta.env.VITE_MAP_TILE_ATTRIBUTION as string | undefined)?.trim() || DEFAULT_OSM_ATTR,
    maxZoom: 19,
    maxNativeZoom: 19,
    isDark: false,
  },
  terrain: {
    id: 'terrain',
    label: 'Terrain (Esri World Topo)',
    shortLabel: 'Terrain',
    url:
      (import.meta.env.VITE_MAP_TERRAIN_TILE_URL as string | undefined)?.trim() ||
      DEFAULT_TERRAIN_URL,
    attribution: DEFAULT_TERRAIN_ATTR,
    maxZoom: 18,
    maxNativeZoom: 18,
    isDark: false,
  },
  satellite: {
    id: 'satellite',
    label: MAPTILER_KEY ? 'Satellite (MapTiler)' : 'Satellite (Esri World Imagery)',
    shortLabel: 'Satellite',
    url: SATELLITE_URL,
    attribution: SATELLITE_ATTR,
    maxZoom: 18,
    maxNativeZoom: 18,
    isDark: true,
    keyConfigured: Boolean(MAPTILER_KEY),
  },
}

export const MAP_LAYER_LIST: MapTileProviderId[] = ['terrain', 'osm', 'satellite']

export function getSavedMapLayer(): MapTileProviderId {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (raw && (MAP_LAYER_LIST as string[]).includes(raw)) {
      return raw as MapTileProviderId
    }
  } catch {
    // Ignore storage access errors
  }
  return MAP_DEFAULT_PROVIDER_ID
}

export function saveMapLayer(layer: MapTileProviderId): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, layer)
  } catch {
    // Ignore storage access errors
  }
}

/** TileLayer options aligned with OpenStreetMap tile usage policies. */
export const OSM_TILE_LAYER_OPTIONS = {
  updateWhenIdle: true,
  updateWhenZooming: false,
  keepBuffer: 2,
  detectRetina: false,
}

/**
 * Street View configuration helper (strictly separate from Satellite imagery).
 * Never fabricates API keys — displays a clear setup notice when unconfigured.
 */
export function getStreetViewInfo(lat: number, lng: number): {
  configured: boolean
  providerLabel: string
  embedUrl: string | null
  externalUrl: string
  setupMessage: string | null
} {
  const safeLat = Number(lat).toFixed(5)
  const safeLng = Number(lng).toFixed(5)
  const externalMapillary = `https://www.mapillary.com/app/?lat=${safeLat}&lng=${safeLng}&z=17`
  if (GOOGLE_MAPS_API_KEY) {
    return {
      configured: true,
      providerLabel: 'Google Street View',
      embedUrl: `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}&location=${safeLat},${safeLng}&heading=210&pitch=10&fov=80`,
      externalUrl: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${safeLat},${safeLng}`,
      setupMessage: null,
    }
  }
  return {
    configured: false,
    providerLabel: 'Not configured',
    embedUrl: null,
    externalUrl: externalMapillary,
    setupMessage:
      'Google Street View is not configured (missing VITE_GOOGLE_MAPS_API_KEY in frontend/.env). Note: Street View is street-level imagery, distinct from Satellite imagery. You can optionally view community street imagery on Mapillary or configure a domain-restricted Google Maps Platform key.',
  }
}
