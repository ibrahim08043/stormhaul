import { useEffect, useMemo, useRef, useState } from 'react'
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  AttributionControl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type MapGeoJSONFeature,
  type MapMouseEvent,
} from 'maplibre-gl'
import type {
  FeatureCollection,
  LineString,
  Point,
} from 'geojson'
import type {
  RouteAnalysis,
  RouteOption,
  WeatherSnapshot,
  RiskLevel,
} from '../../types/api'
import { MAP_STYLE } from '../../lib/mapStyle'
import { RISK_LEVELS, RISK_META } from '../../lib/risk'
import { cn } from '../../lib/cn'
import type { MapLayers } from '../../store/uiStore'

interface RouteFeatureProperties {
  routeId: string
  label: string
  selected: boolean
  recommended: boolean
}

interface CheckpointFeatureProperties {
  checkpointId: string
  routeId: string
  sequence: number
  risk: RiskLevel
  selected: boolean
  eta: string
  distance: number
}

interface WeatherFeatureProperties {
  risk: RiskLevel
  wind: number | null
  rain: number | null
  snow: number | null
  distance: number
}

interface HoverState {
  x: number
  y: number
  kind: 'route' | 'checkpoint' | 'weather'
  title: string
  subtitle: string
  risk?: RiskLevel
}

const riskColor: ExpressionSpecification = [
  'match',
  ['get', 'risk'],
  'LOW',
  RISK_META.LOW.color,
  'MODERATE',
  RISK_META.MODERATE.color,
  'HIGH',
  RISK_META.HIGH.color,
  'SEVERE',
  RISK_META.SEVERE.color,
  'NO_TRAVEL',
  RISK_META.NO_TRAVEL.color,
  RISK_META.UNKNOWN.color,
]

const emptyLines: FeatureCollection<LineString, RouteFeatureProperties> = {
  type: 'FeatureCollection',
  features: [],
}

const emptyPoints: FeatureCollection<Point> = {
  type: 'FeatureCollection',
  features: [],
}

function routeBounds(routes: RouteOption[]): LngLatBounds | null {
  const bounds = new LngLatBounds()
  let found = false
  for (const route of routes) {
    for (const coordinate of route.geometry.coordinates) {
      const [lon, lat] = coordinate
      if (Number.isFinite(lon) && Number.isFinite(lat)) {
        bounds.extend([lon, lat])
        found = true
      }
    }
  }
  return found ? bounds : null
}

function addLayers(map: MapLibreMap) {
  map.addSource('stormhaul-routes', { type: 'geojson', data: emptyLines })
  map.addSource('stormhaul-checkpoints', { type: 'geojson', data: emptyPoints })
  map.addSource('stormhaul-weather', { type: 'geojson', data: emptyPoints })

  map.addLayer({
    id: 'weather-heat',
    type: 'circle',
    source: 'stormhaul-weather',
    paint: {
      'circle-color': riskColor,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 20, 5, 36, 7, 60, 9, 90],
      'circle-opacity': 0.28,
      'circle-blur': 1,
    },
  })

  map.addLayer({
    id: 'weather-samples',
    type: 'circle',
    source: 'stormhaul-weather',
    paint: {
      'circle-color': riskColor,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.6, 7, 2.7, 10, 4],
      'circle-opacity': 0.72,
      'circle-stroke-color': 'rgba(16,17,15,0.85)',
      'circle-stroke-width': 0.8,
    },
  })

  map.addLayer({
    id: 'route-glow',
    type: 'line',
    source: 'stormhaul-routes',
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
    },
    paint: {
      'line-color': '#D8FF3E',
      'line-width': ['case', ['get', 'selected'], 13, 0],
      'line-opacity': ['case', ['get', 'selected'], 0.08, 0],
      'line-blur': 6,
    },
  })

  map.addLayer({
    id: 'route-casing',
    type: 'line',
    source: 'stormhaul-routes',
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
    },
    paint: {
      'line-color': '#10110F',
      'line-width': ['case', ['get', 'selected'], 6.5, 4.5],
      'line-opacity': 0.9,
    },
  })

  map.addLayer({
    id: 'route-line',
    type: 'line',
    source: 'stormhaul-routes',
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
      'line-sort-key': [
        'case',
        ['get', 'selected'],
        3,
        ['get', 'recommended'],
        2,
        1,
      ],
    },
    paint: {
      'line-color': [
        'case',
        ['get', 'selected'],
        '#D8FF3E',
        ['get', 'recommended'],
        '#A6C72F',
        '#6D7168',
      ],
      'line-width': [
        'case',
        ['get', 'selected'],
        3.5,
        ['get', 'recommended'],
        2.2,
        1.5,
      ],
      'line-opacity': [
        'case',
        ['get', 'selected'],
        1,
        ['get', 'recommended'],
        0.75,
        0.42,
      ],
    },
  })

  map.addLayer({
    id: 'route-hit',
    type: 'line',
    source: 'stormhaul-routes',
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
    },
    paint: {
      'line-color': '#000000',
      'line-width': 22,
      'line-opacity': 0.001,
    },
  })

  map.addLayer({
    id: 'checkpoint-glow',
    type: 'circle',
    source: 'stormhaul-checkpoints',
    paint: {
      'circle-color': riskColor,
      'circle-radius': ['case', ['get', 'selected'], 13, 9],
      'circle-opacity': ['case', ['get', 'selected'], 0.35, 0.16],
      'circle-blur': 0.8,
    },
  })

  map.addLayer({
    id: 'checkpoint-dots',
    type: 'circle',
    source: 'stormhaul-checkpoints',
    paint: {
      'circle-color': riskColor,
      'circle-radius': ['case', ['get', 'selected'], 6.5, 4.3],
      'circle-stroke-color': ['case', ['get', 'selected'], '#F2F0E8', '#10110F'],
      'circle-stroke-width': ['case', ['get', 'selected'], 2, 1.3],
      'circle-opacity': 1,
    },
  })

  map.addLayer({
    id: 'checkpoint-hit',
    type: 'circle',
    source: 'stormhaul-checkpoints',
    paint: {
      'circle-color': '#000000',
      'circle-radius': 13,
      'circle-opacity': 0.001,
    },
  })
}

function endpointMarker(label: string, name: string, kind: 'origin' | 'destination') {
  const el = document.createElement('div')
  el.style.display = 'flex'
  el.style.alignItems = 'center'
  el.style.gap = '6px'
  el.style.pointerEvents = 'none'
  el.style.whiteSpace = 'nowrap'

  const dot = document.createElement('span')
  dot.style.width = kind === 'origin' ? '11px' : '12px'
  dot.style.height = kind === 'origin' ? '11px' : '12px'
  dot.style.borderRadius = kind === 'origin' ? '50%' : '2px'
  dot.style.background = kind === 'origin' ? '#F2F0E8' : '#D8FF3E'
  dot.style.border = '2px solid #10110F'
  dot.style.boxShadow = '0 0 0 1px rgba(242,240,232,.28)'
  dot.style.flex = '0 0 auto'

  const text = document.createElement('span')
  text.style.fontFamily = '"IBM Plex Mono", monospace'
  text.style.fontSize = '8px'
  text.style.letterSpacing = '0.1em'
  text.style.textTransform = 'uppercase'
  text.style.color = '#F2F0E8'
  text.style.background = 'rgba(16,17,15,.86)'
  text.style.border = '1px solid rgba(71,77,63,.7)'
  text.style.padding = '3px 5px'
  text.style.maxWidth = '155px'
  text.style.overflow = 'hidden'
  text.style.textOverflow = 'ellipsis'
  text.textContent = `${label} · ${name}`

  el.append(dot, text)
  return el
}

interface RouteMapProps {
  analysis: RouteAnalysis
  routes: RouteOption[]
  selectedRoute: RouteOption
  selectedCheckpointId: string | null
  snapshot?: WeatherSnapshot
  layers: MapLayers
  className?: string
  onSelectRoute: (routeId: string) => void
  onSelectCheckpoint: (checkpointId: string) => void
}

export function RouteMap({
  analysis,
  routes,
  selectedRoute,
  selectedCheckpointId,
  snapshot,
  layers,
  className,
  onSelectRoute,
  onSelectCheckpoint,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<Marker[]>([])
  const initialFitRef = useRef(false)
  const previousRouteRef = useRef(selectedRoute.id)
  const callbacksRef = useRef({ onSelectRoute, onSelectCheckpoint })
  const [ready, setReady] = useState(false)
  const [hover, setHover] = useState<HoverState | null>(null)

  useEffect(() => {
    callbacksRef.current = { onSelectRoute, onSelectCheckpoint }
  }, [onSelectRoute, onSelectCheckpoint])

  const routeData = useMemo<FeatureCollection<LineString, RouteFeatureProperties>>(
    () => ({
      type: 'FeatureCollection',
      features: routes.map((route) => ({
        type: 'Feature',
        properties: {
          routeId: route.id,
          label: route.label,
          selected: route.id === selectedRoute.id,
          recommended: route.is_recommended,
        },
        geometry: route.geometry,
      })),
    }),
    [routes, selectedRoute.id],
  )

  const checkpointData = useMemo<FeatureCollection<Point, CheckpointFeatureProperties>>(
    () => ({
      type: 'FeatureCollection',
      features: selectedRoute.checkpoints.map((checkpoint) => ({
        type: 'Feature',
        properties: {
          checkpointId: checkpoint.id,
          routeId: selectedRoute.id,
          sequence: checkpoint.sequence,
          risk: checkpoint.load_adjusted_risk,
          selected: checkpoint.id === selectedCheckpointId,
          eta: checkpoint.eta,
          distance: checkpoint.distance_miles,
        },
        geometry: {
          type: 'Point',
          coordinates: [checkpoint.coordinates.lon, checkpoint.coordinates.lat],
        },
      })),
    }),
    [selectedRoute, selectedCheckpointId],
  )

  const weatherData = useMemo<FeatureCollection<Point, WeatherFeatureProperties>>(
    () => ({
      type: 'FeatureCollection',
      features: (snapshot?.grid ?? []).map((point) => ({
        type: 'Feature',
        properties: {
          risk: point.risk,
          wind: point.wind_mph,
          rain: point.rain_in_hr,
          snow: point.snow_in_hr,
          distance: point.distance_miles,
        },
        geometry: {
          type: 'Point',
          coordinates: [point.lon, point.lat],
        },
      })),
    }),
    [snapshot],
  )

  useEffect(() => {
    if (!containerRef.current) return

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [
        (analysis.origin.lon + analysis.destination.lon) / 2,
        (analysis.origin.lat + analysis.destination.lat) / 2,
      ],
      zoom: 4.3,
      attributionControl: false,
      maxZoom: 15,
      minZoom: 2,
      pitchWithRotate: false,
      dragRotate: false,
      fadeDuration: 120,
    })
    mapRef.current = map
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 90 }), 'bottom-right')
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: '© OpenStreetMap contributors · © CARTO',
      }),
      'bottom-right',
    )

    const originMarker = new Marker({
      element: endpointMarker(
        'FROM',
        analysis.origin.name.split(',')[0],
        'origin',
      ),
      anchor: 'left',
      offset: [9, 0],
    })
      .setLngLat([analysis.origin.lon, analysis.origin.lat])
      .addTo(map)

    const destinationMarker = new Marker({
      element: endpointMarker(
        'TO',
        analysis.destination.name.split(',')[0],
        'destination',
      ),
      anchor: 'left',
      offset: [9, 0],
    })
      .setLngLat([analysis.destination.lon, analysis.destination.lat])
      .addTo(map)
    markersRef.current = [originMarker, destinationMarker]

    map.on('load', () => {
      addLayers(map)
      setReady(true)
    })

    interface HitFeatures {
      checkpoint: MapGeoJSONFeature | null
      route: MapGeoJSONFeature | null
      weather: MapGeoJSONFeature | null
    }

    const queryAt = (event: MapMouseEvent): HitFeatures => {
      if (!map.getLayer('checkpoint-hit')) {
        return { checkpoint: null, route: null, weather: null }
      }
      const checkpoint =
        map.queryRenderedFeatures(event.point, { layers: ['checkpoint-hit'] })[0] ??
        null
      const route =
        map.queryRenderedFeatures(event.point, { layers: ['route-hit'] })[0] ?? null
      const weather =
        map.queryRenderedFeatures(event.point, { layers: ['weather-samples'] })[0] ??
        null
      return { checkpoint, route, weather }
    }

    const handleMove = (event: MapMouseEvent) => {
      if (!map.isStyleLoaded()) return
      const features = queryAt(event)
      const width = map.getContainer().clientWidth
      const height = map.getContainer().clientHeight
      const x = Math.min(event.point.x + 14, width - 240)
      const y = Math.min(event.point.y + 14, height - 120)
      let next: HoverState | null = null

      if (features.checkpoint) {
        const props = features.checkpoint.properties
        next = {
          x,
          y,
          kind: 'checkpoint',
          title: `CP ${String(props.sequence)} · ${String(props.risk).replace('_', ' ')}`,
          subtitle: `${Number(props.distance).toFixed(1)} mi · click for checkpoint dossier`,
          risk: props.risk as RiskLevel,
        }
        map.getCanvas().style.cursor = 'pointer'
      } else if (features.route) {
        const props = features.route.properties
        next = {
          x,
          y,
          kind: 'route',
          title: props.label as string,
          subtitle: props.selected ? 'Selected route' : 'Click to inspect this route',
        }
        map.getCanvas().style.cursor = 'pointer'
      } else if (features.weather && layers.weather) {
        const props = features.weather.properties
        next = {
          x,
          y,
          kind: 'weather',
          title: `${String(props.risk).replace('_', ' ')} · ${Number(props.distance).toFixed(1)} mi`,
          subtitle: `Wind ${props.wind ?? '—'} mph · Rain ${props.rain ?? '—'} in/h · Snow ${props.snow ?? '—'} in/h`,
          risk: props.risk as RiskLevel,
        }
        map.getCanvas().style.cursor = 'crosshair'
      } else {
        map.getCanvas().style.cursor = ''
      }

      setHover(next)
    }

    const handleLeave = () => {
      setHover(null)
      map.getCanvas().style.cursor = ''
    }

    const handleClick = (event: MapMouseEvent) => {
      if (!map.isStyleLoaded()) return
      const features = queryAt(event)
      if (features.checkpoint) {
        callbacksRef.current.onSelectCheckpoint(
          features.checkpoint.properties.checkpointId as string,
        )
        return
      }
      if (features.route) {
        callbacksRef.current.onSelectRoute(features.route.properties.routeId as string)
      }
    }

    map.on('mousemove', handleMove)
    map.on('mouseout', handleLeave)
    map.on('click', handleClick)
    map.on('dragstart', handleLeave)

    const fitAll = () => {
      const bounds = routeBounds(routes)
      if (!bounds) return
      map.fitBounds(bounds, {
        padding: { top: 74, right: 60, bottom: 84, left: 60 },
        duration: 0,
        maxZoom: 9,
      })
    }
    map.once('load', fitAll)

    return () => {
      map.off('mousemove', handleMove)
      map.off('mouseout', handleLeave)
      map.off('click', handleClick)
      map.off('dragstart', handleLeave)
      markersRef.current.forEach((marker) => marker.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
      setReady(false)
    }
    // The map is intentionally rebuilt only when the analysis identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis.id])

  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    const source = map?.getSource('stormhaul-routes') as GeoJSONSource | undefined
    source?.setData(routeData)
  }, [ready, routeData])

  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    const source = map?.getSource('stormhaul-checkpoints') as GeoJSONSource | undefined
    source?.setData(checkpointData)
  }, [ready, checkpointData])

  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    const source = map?.getSource('stormhaul-weather') as GeoJSONSource | undefined
    source?.setData(weatherData)
  }, [ready, weatherData])

  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    if (!map) return
    const setVisibility = (layerId: string, visible: boolean) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none')
      }
    }
    setVisibility('route-glow', layers.routes)
    setVisibility('route-casing', layers.routes)
    setVisibility('route-line', layers.routes)
    setVisibility('route-hit', layers.routes)
    setVisibility('checkpoint-glow', layers.checkpoints)
    setVisibility('checkpoint-dots', layers.checkpoints)
    setVisibility('checkpoint-hit', layers.checkpoints)
    setVisibility('weather-heat', layers.weather)
    setVisibility('weather-samples', layers.weather)
  }, [ready, layers])

  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    if (!map) return

    if (!initialFitRef.current) {
      initialFitRef.current = true
      previousRouteRef.current = selectedRoute.id
      return
    }
    if (selectedRoute.id === previousRouteRef.current) return
    previousRouteRef.current = selectedRoute.id
    const bounds = routeBounds([selectedRoute])
    if (bounds) {
      map.fitBounds(bounds, {
        padding: { top: 74, right: 60, bottom: 84, left: 60 },
        duration: 650,
        maxZoom: 9.5,
      })
    }
  }, [ready, selectedRoute])

  return (
    <div className={cn('relative h-full min-h-[420px] w-full overflow-hidden bg-ink-850', className)}>
      <div ref={containerRef} className="absolute inset-0" aria-label="Interactive route map" />

      {hover && (
        <div
          className="pointer-events-none absolute z-20 min-w-[180px] max-w-[230px] border border-line bg-ink-950/95 px-3 py-2 shadow-panel"
          style={{ left: hover.x, top: hover.y }}
        >
          <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-paper">
            {hover.title}
          </p>
          <p className="mt-1 text-[9px] leading-4 text-muted">{hover.subtitle}</p>
          {hover.risk && (
            <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: RISK_META[hover.risk].color }}
              />
              Load-adjusted risk
            </p>
          )}
        </div>
      )}

      <div className="absolute bottom-8 left-3 z-10 hidden border border-line bg-ink-950/90 px-3 py-2.5 shadow-panel sm:block">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-faint">Risk</span>
          {RISK_LEVELS.map((level) => (
            <span key={level} className="flex items-center gap-1">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: RISK_META[level].color }}
              />
              <span className="font-mono text-[7px] uppercase tracking-[0.06em] text-muted">
                {RISK_META[level].shortLabel}
              </span>
            </span>
          ))}
        </div>
        <p className="mt-1.5 border-t border-line-soft pt-1.5 font-mono text-[7px] uppercase tracking-[0.06em] text-faint">
          Weather cells interpolate real corridor samples
        </p>
      </div>

      <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2 border border-line bg-ink-950/85 px-2.5 py-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-lime" />
        <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-muted">
          {selectedRoute.label} · {selectedRoute.checkpoints.length} checkpoints
        </span>
      </div>
    </div>
  )
}
