import type { RiskLevel, WeatherCheckpoint } from '../types/api'

export interface RiskMeta {
  label: string
  shortLabel: string
  color: string
  textClass: string
  bgClass: string
  borderClass: string
}

export const RISK_META: Record<RiskLevel, RiskMeta> = {
  UNKNOWN: {
    label: 'Unknown',
    shortLabel: 'UNK',
    color: '#6F7368',
    textClass: 'text-faint',
    bgClass: 'bg-faint/10',
    borderClass: 'border-faint/30',
  },
  LOW: {
    label: 'Low',
    shortLabel: 'LOW',
    color: '#58C98A',
    textClass: 'text-signal-green',
    bgClass: 'bg-signal-green/10',
    borderClass: 'border-signal-green/30',
  },
  MODERATE: {
    label: 'Moderate',
    shortLabel: 'MOD',
    color: '#FFC857',
    textClass: 'text-signal-amber',
    bgClass: 'bg-signal-amber/10',
    borderClass: 'border-signal-amber/30',
  },
  HIGH: {
    label: 'High',
    shortLabel: 'HIGH',
    color: '#FF7138',
    textClass: 'text-signal-orange',
    bgClass: 'bg-signal-orange/10',
    borderClass: 'border-signal-orange/30',
  },
  SEVERE: {
    label: 'Severe',
    shortLabel: 'SEV',
    color: '#FF4D42',
    textClass: 'text-signal-red',
    bgClass: 'bg-signal-red/10',
    borderClass: 'border-signal-red/30',
  },
  NO_TRAVEL: {
    label: 'No travel',
    shortLabel: 'NO GO',
    color: '#A70F18',
    textClass: 'text-[#FF7A70]',
    bgClass: 'bg-signal-deep/25',
    borderClass: 'border-signal-red/50',
  },
}

export const RISK_ORDER: Record<RiskLevel, number> = {
  UNKNOWN: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  SEVERE: 4,
  NO_TRAVEL: 5,
}

export const RISK_LEVELS: RiskLevel[] = [
  'LOW',
  'MODERATE',
  'HIGH',
  'SEVERE',
  'NO_TRAVEL',
]

export function highestRisk(levels: RiskLevel[]): RiskLevel {
  return levels.reduce<RiskLevel>((highest, level) => {
    return RISK_ORDER[level] > RISK_ORDER[highest] ? level : highest
  }, 'UNKNOWN')
}

export function isRiskLevel(value: string): value is RiskLevel {
  return value in RISK_ORDER
}

export function riskMeta(level: RiskLevel | string): RiskMeta {
  return isRiskLevel(level) ? RISK_META[level] : RISK_META.UNKNOWN
}

export function isHazardous(level: RiskLevel): boolean {
  return level === 'HIGH' || level === 'SEVERE' || level === 'NO_TRAVEL'
}

export function checkpointRisk(checkpoint: WeatherCheckpoint): RiskLevel {
  return checkpoint.load_adjusted_risk
}

export function riskDescription(level: RiskLevel): string {
  switch (level) {
    case 'LOW':
      return 'Within the lowest band. Not a guarantee of safe road conditions.'
    case 'MODERATE':
      return 'Elevated conditions. Reduce speed and review the affected segment.'
    case 'HIGH':
      return 'High-risk driving conditions. Dispatch review required.'
    case 'SEVERE':
      return 'Severe exposure. Avoid the affected segment where an alternative exists.'
    case 'NO_TRAVEL':
      return 'Conditions exceed the no-travel threshold. Do not dispatch through this segment.'
    default:
      return 'Forecast data unavailable. Treat as unknown, never as safe.'
  }
}

export const RISK_THRESHOLDS = [
  {
    level: 'LOW' as const,
    wind: '< 25 mph',
    rain: '< 0.10 in/h',
    snow: '< 0.5 in/h',
  },
  {
    level: 'MODERATE' as const,
    wind: '25–<35 mph',
    rain: '0.10–0.25 in/h',
    snow: '0.5–1.0 in/h',
  },
  {
    level: 'HIGH' as const,
    wind: '35–<45 mph',
    rain: '>0.25–0.50 in/h',
    snow: '>1.0–2.0 in/h',
  },
  {
    level: 'SEVERE' as const,
    wind: '45–<55 mph',
    rain: '>0.50–1.00 in/h',
    snow: '>2.0–3.0 in/h',
  },
  {
    level: 'NO_TRAVEL' as const,
    wind: '≥ 55 mph',
    rain: '> 1.00 in/h',
    snow: '> 3.0 in/h',
  },
]
