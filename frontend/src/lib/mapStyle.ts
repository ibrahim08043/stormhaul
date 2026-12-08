import type { StyleSpecification } from 'maplibre-gl'

export const MAP_ATTRIBUTION = '© OpenStreetMap contributors · © CARTO'

const CONFIGURED_STYLE = import.meta.env.VITE_MAP_STYLE_URL?.trim()
const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY?.trim()

if (import.meta.env.DEV && !CARTO_API_KEY) {
  // eslint-disable-next-line no-console
  console.warn(
    '[STORMHAUL] VITE_CARTO_API_KEY is not set: CARTO Dark Matter basemap tiles will not load. Set VITE_CARTO_API_KEY in .env.',
  )
}

function cartoTileUrl(subdomain: string, key?: string) {
  const base = `https://${subdomain}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png`
  return key && key.length > 0 ? `${base}?key=${encodeURIComponent(key)}` : base
}

export const DEFAULT_MAP_STYLE: StyleSpecification = {
  version: 8,
  name: 'STORMHAUL Basemap',
  sources: {
    carto: {
      type: 'raster',
      tiles: [
        cartoTileUrl('a', CARTO_API_KEY),
        cartoTileUrl('b', CARTO_API_KEY),
        cartoTileUrl('c', CARTO_API_KEY),
      ],
      tileSize: 256,
      maxzoom: 20,
      attribution: MAP_ATTRIBUTION,
    },
  },
  layers: [
    {
      id: 'basemap',
      type: 'raster',
      source: 'carto',
      paint: {
        'raster-saturation': -0.72,
        'raster-contrast': 0.12,
        'raster-brightness-min': 0.02,
        'raster-brightness-max': 0.5,
      },
    },
  ],
}

export const MAP_STYLE: string | StyleSpecification =
  CONFIGURED_STYLE && CONFIGURED_STYLE.length > 0 ? CONFIGURED_STYLE : DEFAULT_MAP_STYLE
