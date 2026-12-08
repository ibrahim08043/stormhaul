import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  Check,
  LoaderCircle,
  MapPin,
  Search,
} from 'lucide-react'
import { searchLocations } from '../../lib/api'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import type { GeocodeResult, Place } from '../../types/api'
import { cn } from '../../lib/cn'

interface LocationFieldProps {
  label: string
  placeholder: string
  value: Place | null
  onChange: (place: Place | null) => void
  error?: string
  tone?: 'origin' | 'destination'
  disabled?: boolean
}

function placeFromResult(result: GeocodeResult): Place {
  return {
    name: result.display_name,
    lat: result.lat,
    lon: result.lon,
  }
}

export function LocationField({
  label,
  placeholder,
  value,
  onChange,
  error,
  tone = 'origin',
  disabled = false,
}: LocationFieldProps) {
  const id = useId()
  const listboxId = `${id}-listbox`
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState(value?.name ?? '')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const debouncedQuery = useDebouncedValue(query.trim(), 450)
  const isSelected = Boolean(value) && query === value?.name

  useEffect(() => {
    if (value && query !== value.name) setQuery(value.name)
  }, [value, query])

  const geocodeQuery = useQuery({
    queryKey: ['geocode', debouncedQuery],
    queryFn: ({ signal }) => searchLocations(debouncedQuery, signal),
    enabled: open && !isSelected && debouncedQuery.length >= 2 && !disabled,
    staleTime: 10 * 60_000,
    retry: 1,
    placeholderData: (previous) => previous,
  })

  const results = geocodeQuery.data?.results ?? []
  const showResults = open && !isSelected && debouncedQuery.length >= 2
  const isSearching =
    query.trim().length >= 2 &&
    (!geocodeQuery.isFetched || query.trim() !== debouncedQuery)

  function selectPlace(result: GeocodeResult) {
    const place = placeFromResult(result)
    setQuery(place.name)
    onChange(place)
    setOpen(false)
    setActiveIndex(-1)
  }

  function handleInput(next: string) {
    setQuery(next)
    setActiveIndex(-1)
    if (value) onChange(null)
    setOpen(true)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && results.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === 'ArrowUp' && results.length > 0) {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      if (open && activeIndex >= 0 && results[activeIndex]) {
        event.preventDefault()
        selectPlace(results[activeIndex])
      }
    } else if (event.key === 'Escape') {
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="tech-label mb-2 flex items-center gap-2">
        <span
          className={cn(
            'inline-block h-1.5 w-1.5 rounded-full',
            tone === 'origin' ? 'bg-lime' : 'bg-signal-orange',
          )}
        />
        {label}
      </label>
      <div
        className={cn(
          'flex min-h-[52px] items-center gap-3 border bg-ink-950/55 px-3.5 transition-colors',
          error ? 'border-signal-red/60' : 'border-line',
          open && !error && 'border-line-strong',
          disabled && 'opacity-50',
        )}
      >
        {tone === 'origin' ? (
          <MapPin className="h-4 w-4 shrink-0 text-lime" strokeWidth={1.6} />
        ) : (
          <MapPin className="h-4 w-4 shrink-0 text-signal-orange" strokeWidth={1.6} />
        )}
        <div className="min-w-0 flex-1">
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showResults}
            aria-controls={showResults ? listboxId : undefined}
            aria-activedescendant={
              activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
            }
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={query}
            onChange={(event) => handleInput(event.target.value)}
            onFocus={() => {
              if (!isSelected) setOpen(true)
            }}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full bg-transparent py-3 text-[13px] text-paper outline-none placeholder:text-faint"
          />
        </div>
        {isSearching ? (
          <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-muted" />
        ) : isSelected ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-lime" />
        ) : (
          <Search className="h-3.5 w-3.5 shrink-0 text-faint" />
        )}
      </div>

      {isSelected && value && (
        <p className="mt-1.5 font-mono text-[9px] tracking-[0.06em] text-faint">
          {value.lat.toFixed(4)}, {value.lon.toFixed(4)}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#FF8B82]">
          <AlertCircle className="h-3 w-3" />
          {error}
        </p>
      )}

      {showResults && (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-30 border border-line bg-ink-900 shadow-panel">
          {geocodeQuery.isError ? (
            <div className="flex items-start gap-2.5 px-4 py-4 text-[11px] leading-5 text-[#FF9A93]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Location search failed. This may be a provider timeout. Wait a moment and try again.
              </span>
            </div>
          ) : results.length > 0 ? (
            <ul id={listboxId} role="listbox" className="max-h-[280px] overflow-y-auto">
              {results.map((result, index) => (
                <li key={result.place_id + String(index)} role="option" aria-selected={index === activeIndex}>
                  <button
                    type="button"
                    id={`${listboxId}-option-${index}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectPlace(result)}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={cn(
                      'flex w-full items-start gap-3 border-b border-line-soft px-4 py-3 text-left transition-colors last:border-b-0',
                      index === activeIndex ? 'bg-ink-800' : 'hover:bg-ink-850',
                    )}
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] font-medium text-paper">
                        {result.primary_name}
                      </span>
                      <span className="mt-0.5 block line-clamp-2 text-[10px] leading-4 text-muted">
                        {result.secondary_name || result.display_name}
                      </span>
                    </span>
                    {result.country_code && (
                      <span className="ml-auto shrink-0 border border-line px-1.5 py-0.5 font-mono text-[8px] text-faint">
                        {result.country_code}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : !geocodeQuery.isFetching && geocodeQuery.isFetched ? (
            <div className="px-4 py-5 text-[11px] leading-5 text-muted">
              No places match that search. Try a city, address, or landmark with more detail.
            </div>
          ) : (
            <div className="flex items-center gap-2.5 px-4 py-5 text-[11px] text-muted">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              Searching OpenStreetMap…
            </div>
          )}
          <div className="border-t border-line-soft bg-ink-850 px-4 py-2 font-mono text-[8px] uppercase tracking-[0.12em] text-faint">
            Search by OpenStreetMap Nominatim · © OSM contributors
          </div>
        </div>
      )}
    </div>
  )
}
