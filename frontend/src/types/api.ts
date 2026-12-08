import type { LineString } from 'geojson'

export type RiskLevel =
  | 'LOW'
  | 'MODERATE'
  | 'HIGH'
  | 'SEVERE'
  | 'NO_TRAVEL'
  | 'UNKNOWN'

export type RouteStatus = 'RECOMMENDED' | 'ALTERNATIVE' | 'NOT_RECOMMENDED'

export interface Coordinates {
  lat: number
  lon: number
}

export interface Place extends Coordinates {
  name: string
}

export interface GeocodeResult {
  place_id: string
  display_name: string
  primary_name: string
  secondary_name: string
  lat: number
  lon: number
  category: string
  place_type: string
  country_code: string
}

export interface GeocodeResponse {
  results: GeocodeResult[]
  count: number
  provider: string
  attribution: string
}

export interface CheckpointRiskFactors {
  wind: RiskLevel
  rain: RiskLevel
  snow: RiskLevel
}

export interface WeatherCheckpoint {
  id: string
  sequence: number
  coordinates: Coordinates
  distance_miles: number
  represented_miles: number
  eta: string
  forecast_available: boolean
  forecast_time: string | null
  wind_mph: number | null
  rain_in_hr: number | null
  snow_in_hr: number | null
  precipitation_in_hr: number | null
  weather_risk: RiskLevel
  load_adjusted_risk: RiskLevel
  risk_factors: CheckpointRiskFactors
  load_adjustment: string | null
  missing_fields: string[]
}

export interface RouteRisk {
  low_miles: number
  moderate_miles: number
  high_miles: number
  severe_miles: number
  no_travel_miles: number
  unknown_miles: number
  average_risk_score: number | null
  forecast_coverage_pct: number
  dangerous_checkpoint_count: number
  severe_checkpoint_count: number
  no_travel_checkpoint_count: number
  checkpoint_count: number
  highest_risk: RiskLevel
}

export interface RouteOption {
  id: string
  label: string
  sequence: number
  rank: number | null
  status: RouteStatus
  is_recommended: boolean
  recommendation_reason: string
  distance_miles: number
  duration_minutes: number
  arrival_at: string
  geometry: LineString
  highest_risk: RiskLevel
  risk: RouteRisk
  checkpoint_count: number
  checkpoints: WeatherCheckpoint[]
}

export interface ProviderInfo {
  routing: string
  routing_label: string
  routing_fallback: boolean
  weather: string
}

export interface RankingItem {
  route_id: string
  label: string | null
  rank: number
}

export interface Recommendation {
  route_id: string | null
  ranked_route_ids: string[]
  ranking: RankingItem[]
  explanation: string
  no_travel_warning: string
  forecast_warning: string
}

export interface AnalysisSummary {
  route_count: number
  recommended_route_id: string | null
  recommended_label: string | null
  recommended_distance_miles: number | null
  recommended_duration_minutes: number | null
  highest_risk: RiskLevel
  dangerous_route_count: number
  no_travel_route_count: number
  total_checkpoints: number
  all_routes_have_no_travel: boolean
}

export interface RouteAnalysis {
  id: string
  created_at: string
  origin: Place
  destination: Place
  departure_datetime: string
  load_weight_lbs: number
  checkpoint_interval_miles: 10 | 25 | 50
  provider: ProviderInfo
  recommendation: Recommendation
  summary: AnalysisSummary
  warnings: string[]
  routes: RouteOption[]
}

export interface RecentRouteAnalysis {
  id: string
  created_at: string
  origin: Place
  destination: Place
  departure_datetime: string
  load_weight_lbs: number
  checkpoint_interval_miles: number
  route_count: number
  recommended_label: string | null
  recommended_route_id: string | null
  highest_risk: RiskLevel
  average_risk_score: number | null
  no_travel_route_count: number
  forecast_coverage_pct: number | null
  routing_provider_label: string
}

export interface RouteListResponse {
  count: number
  limit: number
  offset: number
  results: RecentRouteAnalysis[]
}

export interface DashboardAlert {
  checkpoint_id: string
  analysis_id: string
  route_id: string
  route_label: string
  origin_name: string
  destination_name: string
  sequence: number
  distance_miles: number
  eta: string
  risk: RiskLevel
  wind_mph: number | null
  rain_in_hr: number | null
  snow_in_hr: number | null
}

export interface DashboardStats {
  total_analyses: number
  total_routes_scored: number
  severe_weather_routes: number
  no_travel_routes: number
  average_route_risk: number | null
  active_weather_alerts: number
}

export interface RiskMileage {
  scope: string
  low: number
  moderate: number
  high: number
  severe: number
  no_travel: number
  unknown: number
}

export interface DashboardResponse {
  generated_at: string
  stats: DashboardStats
  risk_mileage: RiskMileage
  alerts_scope: string
  alerts: DashboardAlert[]
  recent_analyses: RecentRouteAnalysis[]
}

export interface HealthCheck {
  status: string
  [key: string]: unknown
}

export interface HealthResponse {
  status: 'ready' | 'degraded' | 'not_ready' | string
  service: string
  version: string
  timestamp: string
  checks: {
    database: HealthCheck & { engine?: string }
    routing: HealthCheck & {
      mode?: string
      openrouteservice_key_configured?: boolean
      public_fallback_allowed?: boolean
    }
    weather: HealthCheck & { provider?: string; forecast_days?: number }
    geocoding: HealthCheck & { provider?: string }
    cache: HealthCheck & { backend?: string }
  }
  notes: string[]
}

export interface AnalyzeRequest {
  origin: Place
  destination: Place
  departure_datetime: string
  load_weight_lbs: number
  checkpoint_interval_miles: 10 | 25 | 50
}

export interface SnapshotForecast {
  available: boolean
  forecast_time: string | null
  wind_mph: number | null
  rain_in_hr: number | null
  snow_in_hr: number | null
  precipitation_in_hr: number | null
  weather_risk: RiskLevel
  load_adjusted_risk: RiskLevel
  wind_risk: RiskLevel
  rain_risk: RiskLevel
  snow_risk: RiskLevel
  load_adjustment: string | null
  missing_fields: string[]
}

export interface WeatherSnapshotCheckpoint {
  checkpoint_id: string
  sequence: number
  coordinates: Coordinates
  distance_miles: number
  represented_miles: number
  eta: string
  forecast: SnapshotForecast
  eta_assessment: SnapshotForecast & {
    eta: string
    available: boolean
    precipitation_in_hr: number | null
  }
}

export interface WeatherGridPoint {
  lat: number
  lon: number
  distance_miles: number
  cross_offset_miles: number
  forecast_time: string
  wind_mph: number | null
  rain_in_hr: number | null
  snow_in_hr: number | null
  precipitation_in_hr: number | null
  wind_intensity: number
  precip_intensity: number
  risk: RiskLevel
}

export interface CorridorPreview {
  highest_risk: RiskLevel
  severe_checkpoint_count: number
  no_travel_checkpoint_count: number
  hazard_checkpoint_count: number
  average_wind_mph: number | null
  max_wind_mph: number | null
  max_rain_in_hr: number | null
  max_snow_in_hr: number | null
  checkpoint_coverage_pct: number
  grid_coverage_pct: number
}

export interface WeatherSnapshot {
  analysis_id: string
  route_id: string
  route_label: string
  forecast_hour: number
  requested_forecast_time: string
  forecast_time: string
  forecast_horizon_through: string
  available: boolean
  reason: string
  interpretation: string
  provider: string
  corridor: {
    grid_points_returned: number
    grid_points_requested: number
    checkpoint_count: number
    checkpoint_coverage_pct: number
    spacing_miles: number
    cross_offsets_miles: number[]
    spatial_resolution_note: string
  }
  preview: CorridorPreview
  grid: WeatherGridPoint[]
  checkpoints: WeatherSnapshotCheckpoint[]
}

export interface ApiErrorEnvelope {
  error: {
    code: string
    message: string
    details?: unknown
  }
}
