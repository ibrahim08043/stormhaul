import type {
  AnalyzeRequest,
  ApiErrorEnvelope,
  DashboardResponse,
  GeocodeResponse,
  HealthResponse,
  RouteAnalysis,
  RouteListResponse,
  WeatherSnapshot,
} from '../types/api'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(message: string, options: { status?: number; code?: string; details?: unknown } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = options.status ?? 0
    this.code = options.code ?? 'network_error'
    this.details = options.details
  }
}

function isErrorEnvelope(payload: unknown): payload is ApiErrorEnvelope {
  return Boolean(
    payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as ApiErrorEnvelope).error?.message === 'string',
  )
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(
      'The STORMHAUL API could not be reached. Confirm the Django server is running and try again.',
      { code: 'api_unreachable' },
    )
  }

  const payload = await parseJson(response)
  if (!response.ok) {
    if (isErrorEnvelope(payload)) {
      throw new ApiError(payload.error.message, {
        status: response.status,
        code: payload.error.code,
        details: payload.error.details,
      })
    }
    throw new ApiError(`The API returned HTTP ${response.status}.`, {
      status: response.status,
      code: 'api_error',
    })
  }
  return payload as T
}

export function analyzeRoute(payload: AnalyzeRequest): Promise<RouteAnalysis> {
  return request<RouteAnalysis>('/routes/analyze/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getAnalysis(id: string, signal?: AbortSignal): Promise<RouteAnalysis> {
  return request<RouteAnalysis>(`/routes/${encodeURIComponent(id)}/`, { signal })
}

export function getAnalyses(params: {
  limit: number
  offset: number
}): Promise<RouteListResponse> {
  const search = new URLSearchParams({
    limit: String(params.limit),
    offset: String(params.offset),
  })
  return request<RouteListResponse>(`/routes/?${search.toString()}`)
}

export function getDashboard(signal?: AbortSignal): Promise<DashboardResponse> {
  return request<DashboardResponse>('/dashboard/', { signal })
}

export function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeResponse> {
  const search = new URLSearchParams({ q: query, limit: '6' })
  return request<GeocodeResponse>(`/geocode/?${search.toString()}`, { signal })
}

export function getWeatherSnapshot(params: {
  analysisId: string
  routeId: string
  hour: number
  signal?: AbortSignal
}): Promise<WeatherSnapshot> {
  const search = new URLSearchParams({
    route_id: params.routeId,
    hour: String(params.hour),
  })
  return request<WeatherSnapshot>(
    `/routes/${encodeURIComponent(params.analysisId)}/weather/?${search.toString()}`,
    { signal: params.signal },
  )
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}/health/`, {
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('Health check could not reach the API.', { code: 'api_unreachable' })
  }
  const payload = await parseJson(response)
  if (payload && typeof payload === 'object' && 'status' in payload) {
    return payload as HealthResponse
  }
  throw new ApiError(`Health check returned HTTP ${response.status}.`, {
    status: response.status,
  })
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'An unexpected error occurred.'
}

export function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : 'unknown_error'
}
