# Waylit SDK Contract — MVP v0.2

**Status:** MVP contract. The package can be built and packed locally but has not been published to npm.
**Goal:** A framework-independent TypeScript API for ranking supplied walking-route alternatives against supplied environmental observations.
**Boundary:** No live maps, GIS feeds, tracking, safety guarantees, backend, plugin loader, or production package publishing in the MVP.

## 1. Intended developer usage

```ts
import { evaluateRoutes, type EvaluationInput } from 'waylit'

const input: EvaluationInput = { routes, contexts, factors, preset }
const result = evaluateRoutes(input)

console.log(result.recommendedRouteId)
console.log(result.routes[0].factorResults)
console.log(result.explanation)
```

## 2. Public TypeScript interfaces

```ts
export type FactorDirection = 'higher' | 'lower';
export type Observation = number | null; // null explicitly means unknown

export interface FactorDefinition {
  id: string;
  label: string;
  description: string;
  direction: FactorDirection;
  weight: number;                  // finite, >= 0; positive total required for nonzero-detour preference scoring
  bounds: { min: number; max: number }; // finite, min < max
}

export interface Route {
  id: string;
  name: string;
  durationMinutes: number;        // finite, > 0
  description: string;
}

export interface RouteContext {
  routeId: string;
  factors: Record<string, Observation>;
  // absent factor key also means unknown, NOT zero
}

export interface PreferencePreset {
  id: string;
  label: string;
  description: string;
  maxExtraMinutes: number;        // finite, >= 0; 0 selects shortest duration, then route ID
  weightOverrides?: Partial<Record<string, number>>; // finite, >= 0; known factor IDs only
}

export interface EvaluationInput {
  routes: Route[];
  contexts: RouteContext[];
  factors: FactorDefinition[];
  preset: PreferencePreset;
}

export interface FactorResult {
  factorId: string;
  label: string;
  value: Observation;
  normalizedValue: number | null; // 0..1 if known; null otherwise
  effectiveWeight: number;        // normalized positive configured weight
  contribution: number | null;    // effectiveWeight * normalizedValue if known
  status: 'observed' | 'unknown';
}

export interface RouteResult {
  routeId: string;
  durationMinutes: number;
  extraMinutes: number;
  eligible: boolean;
  exclusionReasons: string[];
  score: number | null;           // 0..100; null when ineligible, weighted data incomplete, or strategy abstains
  dataCoverage: number;          // 0..1, fraction of positive factor weight observed; 0 if none configured
  factorResults: FactorResult[];
  missingFactors: string[]; // unknown positively weighted factor IDs
  explanation: string;
}

export type EvaluationStatus = 'recommended' | 'provisional' | 'insufficient_data';
export type RecommendationBasis = 'preference_score' | 'shortest_duration';

export interface EvaluationResult {
  presetId: string;
  status: EvaluationStatus;
  recommendedRouteId: string | null;
  basis: RecommendationBasis | null;
  routes: RouteResult[];
  explanation: string;
  warnings: string[];
}

export interface FactorContribution {
  factorId: string;
  label: string;
  value: number;
  normalizedValue: number;
  weight: number;                  // configured factor or preset weight, before normalization
  contribution: number;            // finite strategy-defined contribution; default uses 0..100 scale
}

export interface ScoringInput {
  route: Route;
  context: RouteContext;
  factors: FactorDefinition[];
  preset: PreferencePreset;
}

export interface ScoringStrategy {
  readonly id: string;
  score(input: ScoringInput): {
    score: number | null;
    observedFactors: FactorContribution[];
    missingFactors: string[];
  };
}

export declare function evaluateRoutes(input: EvaluationInput, strategy?: ScoringStrategy): EvaluationResult;
```

The input reuses the existing `Route` and `RouteContext` interfaces rather than defining a competing embedded-observation route type. The optional strategy argument preserves the existing `ScoringStrategy` seam. The React demo consumes the SDK but is not an SDK dependency. Import published-package consumers from `waylit`; demo fixture data is not part of the published package.

## 3. Behavior and policy decisions

### Scoring
- For a known numeric value `v`: normalize as `(v - min)/(max-min)` if `direction='higher'`, or `1-(v-min)/(max-min)` if `direction='lower'`.
- Validate `v` is finite and within bounds. **Reject** out-of-bounds numeric values instead of silently clamping.
- Effective weight is the preset override (when present), else factor weight. Normalize positive weights so they sum to 1. Zero weight means not considered by the default scoring strategy, coverage, or decision-relevant missingness. Zero-weight observations remain visible in factorResults as informational evidence. Custom strategies must honor configured weights; their independent scores are not re-derived by the evaluator.
- The default public route score is `100 * Σ(effectiveWeight * normalizedValue)` when all positively weighted observations are present and the total weight is positive. Retain numerical precision internally; formatting is a UI concern.

### Missing values — deliberately conservative MVP policy
- `null` or absent key means **unknown**, never `0`, full coverage, or an assertion of danger/safety.
- A factor with positive effective weight and unknown observation gets `normalizedValue: null`, `contribution: null`, and contributes nothing to evidence coverage.
- The SDK has no freshness field. Callers should pass stale observations as `null` and preserve their timestamps/provenance in their own data model.
- A route with any such missing observation has `score: null` and cannot win *on environmental scoring*. Return factor-level missingness and the weight-weighted `dataCoverage` separately. Ineligible routes are excluded before calling the scoring strategy; their score is null and `factorResults` is empty.
- If at least one eligible route has complete weighted observations, the highest-scoring complete route may be selected. **If any eligible competitor is incomplete, mark the outcome `provisional`** and explain that unscored alternatives could change the result.
- For nonzero detours, if no eligible route has a complete preference score (including when a custom strategy abstains), return `status: 'insufficient_data'`, `recommendedRouteId: null`. Shortest-only selection is independent of environmental completeness.
- Do not present any normalized score as a personal safety probability.

### Constraints and shortest-walk preset
- Calculate `fastestMinutes = min(routes.durationMinutes)` from the supplied valid routes.
- Eligibility: `durationMinutes <= fastestMinutes + preset.maxExtraMinutes`. Excluded routes **never** win, regardless of score.
- `Shortest Walk` preset sets `maxExtraMinutes: 0`, making only routes tied for minimum duration eligible. Select among equal shortest durations by lexicographic route ID, regardless of preference scores or missing observations. Mark the result `status: 'recommended'` with `basis: 'shortest_duration'`: duration selection is definitive relative to supplied candidates, not proof of environmental quality. Scores, when calculated with positive weights, are informational only. Preserve warnings about unavailable environmental scores. An all-zero or empty factor set is valid for this duration-only policy: no custom strategy is invoked, score is null, coverage is 0, and known factor observations may still be displayed.
- `Better Lighting` preset uses a nonzero detour allowance and higher weighting on the lighting factor. Select highest scored complete route, with tie breaks: shorter duration, then lexicographic ID.

### Validation
- Reject: empty route collection; duplicate route IDs; duplicate factor IDs; invalid route duration; invalid bounds; negative/non-finite weights; zero effective total weight for nonzero-detour scoring; non-finite total weight; negative/non-finite detour; preset override of nonexistent factor ID; nonnumeric/NaN/Infinity/out-of-range observed values.
- Error behavior: use existing project error conventions if present; otherwise throw a descriptive `Error` that identifies field and route/factor.
- Unregistered context keys: ignore with an explicit warning or reject consistently; for MVP **reject** to catch typos.

### Custom scoring strategies

The optional `ScoringStrategy` may use a different scoring algorithm from the default weighted normalized strategy. Before consuming the result of each eligible route's `score()` call, the evaluator validates these invariants:

- The result must be an object with a `score` of `null` or a finite number in the inclusive range 0–100, and arrays for `observedFactors` and `missingFactors`.
- Factor IDs in each list must be registered and unique; the lists must not overlap.
- Observed factor entries must have a string label, a finite numeric value equal to the corresponding known context observation, a finite `normalizedValue` in 0–1, a finite non-negative `weight`, and a finite `contribution`.
- The contract does not require the lists to cover every registered factor, enforce a particular normalization/weighting formula, or reconcile a strategy's score with its reported contributions. Contribution sign and magnitude beyond finiteness are not constrained for custom algorithms.

The evaluator still derives public missingness, coverage and per-factor display contributions from the route context, the configured effective weights, and the strategy's reported normalized values. A factor omitted from `observedFactors` remains unknown in the public factor result; only unknown positively weighted factors are included in public `missingFactors`; the strategy's separate `missingFactors` list is validated but does not override that derivation. If any positively weighted factor is unknown, the evaluator continues to return a null route score. A strategy may also return `null` explicitly. For a zero-detour policy with no positive weights, environmental scoring is not needed and the custom strategy is not called. Strategy-defined score and contribution values still do not override duration-only selection. When positive weights are present, informational strategy outputs must still pass validation; a thrown strategy error still propagates even on a duration-only request. A strategy can list a known context factor as missing if it chooses not to use it; the evaluator does not treat that list as authoritative.

Malformed strategy results throw a descriptive `Error` identifying the strategy, route and invalid field or factor. Errors thrown by the strategy itself propagate unchanged. This validation rejects malformed outputs; it does not establish that a custom algorithm is correct or that a route is safe.

### Explanation
- Must refer to evidence and preferences, e.g., `Route B had the highest weighted preference fit among eligible, fully observed routes; it adds 4 minutes. Route A lacked lighting evidence, so this comparison is provisional.`
- Never output `safe`, `unsafe`, `risk-free`, or `95% safe` on the basis of these inputs.
- All results deterministic given the same input.

The evaluator requires at least one route, and `maxExtraMinutes` must be non-negative. Therefore at least the fastest route is always eligible; `insufficient_data` describes missing weighted evidence, not a case where every non-empty candidate violates the detour constraint.

## 4. Golden synthetic fixture

```ts
const factors: FactorDefinition[] = [
  { id: 'lighting', label: 'Lighting', description: 'Synthetic documented lighting observation.', direction: 'higher', weight: 0.6, bounds: { min: 0, max: 1 } },
  { id: 'open-businesses', label: 'Open businesses', description: 'Synthetic expected-open business count.', direction: 'higher', weight: 0.25, bounds: { min: 0, max: 12 } },
  { id: 'disruptions', label: 'Disruptions', description: 'Synthetic known disruption count.', direction: 'lower', weight: 0.15, bounds: { min: 0, max: 3 } }
];
const routes: Route[] = [
  { id: 'route-a', name: 'Route A', durationMinutes: 12, description: 'A shorter walk along familiar streets.' },
  { id: 'route-b', name: 'Route B', durationMinutes: 16, description: 'A brighter walk through active streets.' },
  { id: 'route-c', name: 'Route C', durationMinutes: 19, description: 'A longer walk with a quieter stretch.' }
];
const contexts: RouteContext[] = [
  { routeId: 'route-a', factors: { lighting: 0.6, 'open-businesses': 2, disruptions: 1 } },
  { routeId: 'route-b', factors: { lighting: 0.95, 'open-businesses': 11, disruptions: 0 } },
  { routeId: 'route-c', factors: { lighting: 0.85, 'open-businesses': 7, disruptions: 0 } }
];
const betterLighting: PreferencePreset = { id: 'better-lighting', label: 'Better lighting', description: 'Prefer routes with better documented lighting.', maxExtraMinutes: 5, weightOverrides: { lighting: 0.75, 'open-businesses': 0.15, disruptions: 0.1 } };
const shortestWalk: PreferencePreset = { id: 'shortest-walk', label: 'Shortest walk', description: 'Keep to the shortest-duration routes.', maxExtraMinutes: 0 };
```

Expected: `betterLighting` recommends **Route B** (Route C is excluded on detour); `shortestWalk` recommends **Route A**. These are **synthetic demonstration inputs**, not factual illumination measurements or safety assessments.

## 5. Acceptance tests (contract tests)

1. Better Lighting fixture recommends Route B and excludes Route C because 19 > 12 + 5.
2. Shortest Walk fixture recommends Route A and excludes all slower routes.
3. A 3-minute maximum detour excludes Route B before the scoring strategy is called.
4. Add a synthetic factor and observations for each route; the evaluator includes it without evaluator changes.
5. Weight overrides can change route rankings in a deliberately crafted fixture.
6. Missing a positively weighted observation yields an unknown factor result, null route score, and coverage below 1; incomplete eligible alternatives make the outcome provisional.
7. Invalid input matrix (NaN, Infinity, negative duration, bad bounds, all zero weights for a nonzero detour, unknown factor ID) yields descriptive failures.
8. Tie scores => shorter duration wins, then stable lexical route ID.
9. Same input evaluated twice => deterministic result.
10. A zero-weight missing observation does not affect the default score, coverage, warning or recommendation; it remains visible as unknown informational evidence.
11. Equal fastest durations select by route ID even with differing or missing environmental scores; an empty factor set is supported for duration-only selection.
12. The React demo imports the SDK. Kane changes preset in the browser and verifies the displayed result; Kane is separate from SDK unit tests.

## 6. Collaboration and integration

1. Reuse `Route`, `RouteContext`, `FactorDefinition`, and `PreferencePreset`; do not create competing definitions.
2. Keep the existing `ScoringStrategy` seam; the evaluator owns route eligibility, result status, and recommendation selection.
3. Keep the SDK framework-independent. The React demo is a consumer, not an SDK dependency.
4. Run build and SDK unit tests; merge only after contract and tests agree. Then attach the demo UI and Kane end-to-end evidence.

## 7. Explicit non-goals

No live routing provider integration, data adapters, backend, database, plugin loading, emergency tracking, or certified safety labeling. The package is ESM-only; CommonJS support is not provided.
