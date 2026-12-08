import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { plannerSchema } from './schema'

const validPlace = {
  name: 'Chicago, Illinois, United States',
  lat: 41.8781,
  lon: -87.6298,
}

const destination = {
  name: 'Detroit, Michigan, United States',
  lat: 42.3314,
  lon: -83.0458,
}

function validValues() {
  return {
    origin: validPlace,
    destination,
    departure: '2026-03-01T12:15',
    load_weight_lbs: 42_000,
    checkpoint_interval_miles: 25 as const,
  }
}

describe('planner schema', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T10:00:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('accepts a complete forward-looking corridor', () => {
    expect(plannerSchema.safeParse(validValues()).success).toBe(true)
  })

  it('requires selected geocoded endpoints', () => {
    const parsed = plannerSchema.safeParse({
      ...validValues(),
      origin: null,
      destination: null,
    })
    expect(parsed.success).toBe(false)
    if (!parsed.success) {
      const paths = parsed.error.issues.map((issue) => issue.path[0])
      expect(paths).toContain('origin')
      expect(paths).toContain('destination')
    }
  })

  it('rejects a departure that is already in the past', () => {
    const parsed = plannerSchema.safeParse({
      ...validValues(),
      departure: '2026-02-28T09:00',
    })
    expect(parsed.success).toBe(false)
  })

  it('enforces the 80,000 lb supported ceiling', () => {
    expect(
      plannerSchema.safeParse({ ...validValues(), load_weight_lbs: 80_000 }).success,
    ).toBe(true)
    expect(
      plannerSchema.safeParse({ ...validValues(), load_weight_lbs: 80_001 }).success,
    ).toBe(false)
    expect(
      plannerSchema.safeParse({ ...validValues(), load_weight_lbs: 0 }).success,
    ).toBe(false)
  })

  it('only allows the three supported checkpoint intervals', () => {
    for (const interval of [10, 25, 50]) {
      expect(
        plannerSchema.safeParse({
          ...validValues(),
          checkpoint_interval_miles: interval,
        }).success,
      ).toBe(true)
    }
    expect(
      plannerSchema.safeParse({
        ...validValues(),
        checkpoint_interval_miles: 20,
      }).success,
    ).toBe(false)
  })

  it('validates coordinate bounds', () => {
    expect(
      plannerSchema.safeParse({
        ...validValues(),
        origin: { ...validPlace, lat: 91 },
      }).success,
    ).toBe(false)
    expect(
      plannerSchema.safeParse({
        ...validValues(),
        origin: { ...validPlace, lon: -181 },
      }).success,
    ).toBe(false)
  })
})
