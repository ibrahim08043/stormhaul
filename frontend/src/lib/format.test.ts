import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  defaultDepartureInput,
  formatDateTime,
  formatDuration,
  formatMiles,
  formatPercent,
  formatWeight,
  localInputToIso,
  shortId,
  toLocalDateTimeInput,
} from './format'

describe('display formatters', () => {
  it('formats miles and load with grouped units', () => {
    expect(formatMiles(281.64)).toBe('281.6 mi')
    expect(formatMiles(null)).toBe('—')
    expect(formatWeight(42000)).toBe('42,000 lb')
  })

  it('formats durations without inventing seconds', () => {
    expect(formatDuration(0)).toBe('0m')
    expect(formatDuration(59)).toBe('59m')
    expect(formatDuration(60)).toBe('1h')
    expect(formatDuration(149.8)).toBe('2h 30m')
    expect(formatDuration(null)).toBe('—')
  })

  it('formats coverage percentages', () => {
    expect(formatPercent(99.94)).toBe('100%')
    expect(formatPercent(87.25, 1)).toBe('87.3%')
    expect(formatPercent(null)).toBe('—')
  })

  it('handles invalid dates without throwing', () => {
    expect(formatDateTime('not-a-date')).toBe('—')
    expect(formatDateTime(null)).toBe('—')
  })

  it('shortens a UUID for technical labels', () => {
    expect(shortId('12345678-90ab-cdef-1234-567890abcdef')).toBe('12345678')
  })
})

describe('departure scheduling', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('rounds a two-hour lead time up to the next quarter hour', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T10:07:00'))
    const result = defaultDepartureInput()
    expect(result).toBe('2026-03-01T12:15')
  })

  it('round-trips a local datetime input through ISO', () => {
    const input = toLocalDateTimeInput(new Date('2026-03-01T12:15:00'))
    const iso = localInputToIso(input)
    expect(new Date(iso).getTime()).toBe(new Date('2026-03-01T12:15:00').getTime())
  })
})
