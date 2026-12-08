import { describe, expect, it } from 'vitest'
import {
  highestRisk,
  isHazardous,
  RISK_LEVELS,
  RISK_META,
  RISK_ORDER,
  RISK_THRESHOLDS,
  riskMeta,
} from './risk'

describe('risk presentation model', () => {
  it('maps every known level to a unique severity rank', () => {
    const ranks = RISK_LEVELS.map((level) => RISK_ORDER[level])
    expect(new Set(ranks).size).toBe(RISK_LEVELS.length)
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  })

  it('has a display definition for every level including UNKNOWN', () => {
    for (const level of [...RISK_LEVELS, 'UNKNOWN' as const]) {
      expect(RISK_META[level].label.length).toBeGreaterThan(0)
      expect(RISK_META[level].color).toMatch(/^#[0-9A-F]{6}$/i)
    }
  })

  it('allows the highest-risk level to win regardless of order', () => {
    expect(highestRisk(['LOW', 'SEVERE', 'MODERATE'])).toBe('SEVERE')
    expect(highestRisk(['NO_TRAVEL', 'LOW'])).toBe('NO_TRAVEL')
    expect(highestRisk([])).toBe('UNKNOWN')
    expect(highestRisk(['UNKNOWN', 'MODERATE'])).toBe('MODERATE')
  })

  it('treats HIGH, SEVERE, and NO_TRAVEL as hazardous only', () => {
    expect(isHazardous('HIGH')).toBe(true)
    expect(isHazardous('SEVERE')).toBe(true)
    expect(isHazardous('NO_TRAVEL')).toBe(true)
    expect(isHazardous('MODERATE')).toBe(false)
    expect(isHazardous('LOW')).toBe(false)
    expect(isHazardous('UNKNOWN')).toBe(false)
  })

  it('falls back to the UNKNOWN style for an unrecognized API value', () => {
    expect(riskMeta('NOT_A_RISK').label).toBe('Unknown')
  })

  it('publishes all five finite threshold bands plus no-travel', () => {
    expect(RISK_THRESHOLDS.map((band) => band.level)).toEqual([
      'LOW',
      'MODERATE',
      'HIGH',
      'SEVERE',
      'NO_TRAVEL',
    ])
    expect(RISK_THRESHOLDS.at(-1)?.wind).toBe('≥ 55 mph')
    expect(RISK_THRESHOLDS.at(-1)?.rain).toBe('> 1.00 in/h')
    expect(RISK_THRESHOLDS.at(-1)?.snow).toBe('> 3.0 in/h')
  })
})
