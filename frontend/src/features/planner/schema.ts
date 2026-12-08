import { z } from 'zod'

const placeShape = z.object({
  name: z.string().min(1, 'Select a place from the search results.'),
  lat: z.number().gte(-90).lte(90),
  lon: z.number().gte(-180).lte(180),
})

export const checkpointIntervals = [10, 25, 50] as const
export type CheckpointInterval = (typeof checkpointIntervals)[number]

export const plannerSchema = z
  .object({
    origin: placeShape.nullable(),
    destination: placeShape.nullable(),
    departure: z
      .string()
      .min(1, 'Choose a departure time.')
      .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Enter a valid departure time.')
      .refine(
        (value) => new Date(value).getTime() >= Date.now() - 2 * 60_000,
        'Departure must be now or in the future.',
      ),
    load_weight_lbs: z
      .number({ invalid_type_error: 'Enter a load weight.' })
      .int('Use a whole pound value.')
      .min(1, 'Load weight must be greater than zero.')
      .max(80_000, 'Maximum supported load is 80,000 lb.'),
    checkpoint_interval_miles: z.union([z.literal(10), z.literal(25), z.literal(50)]),
  })
  .superRefine((values, ctx) => {
    if (!values.origin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['origin'],
        message: 'Select an origin from the search results.',
      })
    }
    if (!values.destination) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['destination'],
        message: 'Select a destination from the search results.',
      })
    }
  })

export type PlannerFormValues = z.infer<typeof plannerSchema>

export const defaultPlannerValues = (departureInput: string): PlannerFormValues => ({
  origin: null,
  destination: null,
  departure: departureInput,
  load_weight_lbs: 42_000,
  checkpoint_interval_miles: 25,
})
