/**
 * Runnable host-app integration. All records are synthetic, including timestamps.
 * Import the installed package, never the repository's internal SDK source.
 */
import {
  evaluateRoutes,
  type EvaluationInput,
  type FactorDefinition,
  type PreferencePreset,
} from 'waylit'

// A host associates its stable candidate IDs with an OSRM-like routing response
// whose durations are in seconds. This is fixture data, not a network request.
interface ProviderCandidate {
  candidateId: string
  label: string
  route: { duration: number; distance: number }
}

interface ContextRecord {
  candidateId: string
  factorId: string
  value: number
  observedAt: string
  source: string
}

const candidateRoutes: ProviderCandidate[] = [
  { candidateId: 'direct', label: 'Direct streets', route: { duration: 600, distance: 760 } },
  { candidateId: 'active', label: 'Active streets', route: { duration: 720, distance: 910 } },
  { candidateId: 'closed', label: 'Closed shortcut', route: { duration: 480, distance: 620 } },
  { candidateId: 'unknown', label: 'Side streets', route: { duration: 690, distance: 850 } },
]

const factors: FactorDefinition[] = [
  { id: 'lighting', label: 'Documented lighting', description: 'Host-supplied fraction of path with documented lighting.', direction: 'higher', bounds: { min: 0, max: 1 }, weight: 3 },
  { id: 'businesses', label: 'Expected-open storefronts', description: 'Host-supplied count, not a measure of pedestrian activity.', direction: 'higher', bounds: { min: 0, max: 12 }, weight: 1 },
]

const fixtureTime = Date.parse('2026-10-24T20:00:00Z')
const recent = '2026-10-24T19:50:00Z'
const stale = '2026-10-23T18:00:00Z'
const observations: ContextRecord[] = [
  { candidateId: 'direct', factorId: 'lighting', value: 0.45, observedAt: recent, source: 'mock-lighting-inventory' },
  { candidateId: 'direct', factorId: 'businesses', value: 2, observedAt: recent, source: 'mock-business-hours' },
  { candidateId: 'active', factorId: 'lighting', value: 0.9, observedAt: recent, source: 'mock-lighting-inventory' },
  { candidateId: 'active', factorId: 'businesses', value: 8, observedAt: recent, source: 'mock-business-hours' },
  { candidateId: 'unknown', factorId: 'lighting', value: 0.7, observedAt: stale, source: 'mock-lighting-inventory' },
  { candidateId: 'unknown', factorId: 'businesses', value: 4, observedAt: recent, source: 'mock-business-hours' },
]

// Host owns hard constraints and source freshness before invoking the SDK.
const excluded = new Map([['closed', 'Mock closure feed marks this candidate closed.']])
const maximumAgeMs = 60 * 60 * 1000 // Example host policy, not a Waylit default.

function toEvaluationInput(preset: PreferencePreset): EvaluationInput {
  const eligibleCandidates = candidateRoutes.filter((candidate) => !excluded.has(candidate.candidateId))
  return {
    routes: eligibleCandidates.map(({ candidateId, label, route }) => ({
      id: candidateId,
      name: label,
      durationMinutes: route.duration / 60,
      description: `${route.distance} m (synthetic provider record)`,
    })),
    factors,
    contexts: eligibleCandidates.map(({ candidateId }) => ({
      routeId: candidateId,
      factors: Object.fromEntries(factors.map((factor) => {
        const record = observations.find((item) => item.candidateId === candidateId && item.factorId === factor.id)
        const age = record ? fixtureTime - Date.parse(record.observedAt) : NaN
        const usable = record && Number.isFinite(age) && age >= 0 && age <= maximumAgeMs
        return [factor.id, usable ? record.value : null]
      })),
    })),
    preset,
  }
}

const preference: PreferencePreset = {
  id: 'lighting-first', label: 'Prefer documented lighting', description: 'Accept up to three extra minutes.', maxExtraMinutes: 3,
}

const preferenceResult = evaluateRoutes(toEvaluationInput(preference))
const shortestResult = evaluateRoutes(toEvaluationInput({ ...preference, id: 'duration-only', maxExtraMinutes: 0 }))

// Application checks the result before presenting it. The raw observations and
// provenance stay with the host; the SDK intentionally has no source/freshness API.
if (preferenceResult.recommendedRouteId !== 'active' || preferenceResult.status !== 'provisional') {
  throw new Error('Expected a provisional active-streets recommendation.')
}
if (preferenceResult.routes.find((route) => route.routeId === 'unknown')?.score !== null) {
  throw new Error('Stale lighting must not be scored as current data.')
}
if (preferenceResult.routes.some((route) => route.routeId === 'closed')) {
  throw new Error('The host must exclude the closed route before evaluating the detour.')
}
if (shortestResult.recommendedRouteId !== 'direct' || shortestResult.basis !== 'shortest_duration') {
  throw new Error('Expected the direct, fastest open candidate.')
}

console.log('Synthetic provider integration:')
console.log(preferenceResult.explanation)
console.log(preferenceResult.warnings.join('\n'))
console.log(shortestResult.explanation)
console.log('Host exclusions:', Object.fromEntries(excluded))
console.log('Source metadata kept by host:', observations.map(({ candidateId, factorId, source, observedAt }) => ({ candidateId, factorId, source, observedAt })))
