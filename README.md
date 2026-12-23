# Waylit

**Evaluate the trade-off beyond the shortest path.**

Waylit is an open-source, provider-agnostic TypeScript SDK for evaluating and ranking existing candidate routes using contextual observations and configurable policies. Give it routes, observations, and preferences; it returns eligibility, scores, a deterministic recommendation, and an explanation.

Waylit is not a navigation engine: it does not generate routes, fetch live data, or depend on a mapping provider, React, a backend, or an AI service.

[Quickstart](#quickstart) · [Architecture](#architecture) · [SDK contract](docs/sdk-contract.md) · [Contributing](CONTRIBUTING.md)

## Why Waylit

Applications often have route alternatives but need a separate decision layer to compare them against user preferences. Waylit keeps that evaluation independent of the routing provider: define numeric factors, supply observations, set a detour budget, and receive a recommendation your application can explain.

The SDK separates hard eligibility constraints from soft preferences and makes incomplete observations visible rather than turning unknown values into reassuring scores.

## Installation status

Waylit is **not currently published to npm**. To build and try the package locally, use Node.js 22 (the version used by CI) and npm:

```sh
git clone https://github.com/HimaniGaur/waylit.git
cd waylit
npm ci
npm run build:sdk
npm pack
mkdir ../waylit-consumer
cd ../waylit-consumer
npm init -y
npm pkg set type=module
npm install ../waylit/waylit-0.1.0.tgz
```

The packed package is ESM and includes TypeScript declarations. It has no runtime dependencies. The evaluator targets ES2022; use a JavaScript runtime that supports ES modules and ES2022.

## Quickstart

After installing the package, import its public API from `waylit`:

```ts
import {
  evaluateRoutes,
  type FactorDefinition,
  type PreferencePreset,
  type Route,
  type RouteContext,
} from 'waylit'

const routes: Route[] = [
  { id: 'quiet', name: 'Quiet streets', durationMinutes: 10, description: 'A direct route.' },
  { id: 'active', name: 'Active streets', durationMinutes: 12, description: 'Two minutes longer.' },
]

const factors: FactorDefinition[] = [
  {
    id: 'activity',
    label: 'Street activity',
    description: 'Observed activity on the route.',
    direction: 'higher',
    weight: 1,
    bounds: { min: 0, max: 10 },
  },
]

const contexts: RouteContext[] = [
  { routeId: 'quiet', factors: { activity: 2 } },
  { routeId: 'active', factors: { activity: 9 } },
]

const policy: PreferencePreset = {
  id: 'prefer-activity',
  label: 'Prefer activity',
  description: 'Favor routes with higher observed activity.',
  maxExtraMinutes: 3,
}

const result = evaluateRoutes({ routes, contexts, factors, preset: policy })
const recommended = routes.find((route) => route.id === result.recommendedRouteId)

console.log(recommended?.name) // "Active streets"
console.log(result.explanation)
// Active streets had the highest preference score among eligible routes and adds 2 minutes over the fastest route.
```

Save the example as `example.ts` in the consumer directory. To compile and run it:

```sh
npm install --save-dev typescript
npx tsc example.ts --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --outDir compiled
node compiled/example.js
```

Expected recommendation: `Active streets`. The two routes score 20 and 90 respectively, and the two-minute detour is within the three-minute budget.

The example uses developer-supplied observations; it does not imply that Waylit collects or verifies them.

## Architecture

```text
Host application
  Routing provider -> candidate routes + durations
  Context sources  -> numeric observations (or null)
  Product policy   -> factor definitions + user preferences
                           |
                           v
                    evaluateRoutes()
                    1. Validate inputs
                    2. Apply maximum-detour constraint
                    3. Score eligible routes
                    4. Check observation completeness
                    5. Select deterministically + explain
                           |
                           v
             Recommendation, per-route results, warnings
```

- [`src/sdk/index.ts`](src/sdk/index.ts): public types, validation, evaluator, and default `weightedNormalizedScoring` strategy. The optional second argument to `evaluateRoutes` accepts a `ScoringStrategy`.
- [`src/sdk/example.ts`](src/sdk/example.ts): synthetic routes, factors, and preference presets.
- [`src/ui/`](src/ui/): React demonstration and scenario controls. UI logic supplies inputs to the SDK; it is outside the runtime package.
- [`scripts/consumer-smoke.mjs`](scripts/consumer-smoke.mjs): packs the SDK, installs it in a temporary consumer, compiles TypeScript, and checks runtime behavior and package contents.

Try the [runnable provider-shaped integration example](examples/provider-integration/README.md), tested against the packed SDK. It demonstrates adapting seconds to minutes, matching contextual observations, handling stale data, and excluding a closure outside the SDK. Provider adapters and observation freshness belong to the host application. The SDK accepts normalized input objects and performs no network requests.

## API examples

The following examples reuse `routes`, `contexts`, `factors`, and `policy` from the quickstart.

### Change the detour budget

```ts
const shortestOnly = evaluateRoutes({
  routes, contexts, factors,
  preset: { ...policy, id: 'no-detour', maxExtraMinutes: 0 },
})
console.log(shortestOnly.recommendedRouteId) // "quiet"
console.log(shortestOnly.basis) // "shortest_duration"
```

### Handle incomplete observations

```ts
const partial = evaluateRoutes({
  routes, factors, preset: policy,
  contexts: [
    { routeId: 'quiet', factors: { activity: 2 } },
    { routeId: 'active', factors: { activity: null } },
  ],
})
console.log(partial.status) // "provisional"
console.log(partial.recommendedRouteId) // "quiet"
console.log(partial.routes.find((r) => r.routeId === 'active')?.score) // null
console.log(partial.warnings)
```

Check `status`, `warnings`, and `recommendedRouteId` before presenting a result. A provisional choice does not establish that a route with missing data is worse. When no eligible route has complete positively weighted observations, a nonzero-detour policy returns `insufficient_data` with no recommendation.

### Override a preference weight

```ts
const personalized = evaluateRoutes({
  routes, contexts, factors,
  preset: { ...policy, weightOverrides: { activity: 2 } },
})
```

Weights are relative: changing the only factor's weight does not change its normalized score. With multiple factors, overrides change their relative influence. Use `direction: 'lower'` for factors where smaller observations are preferred.

## Use cases

These are integration patterns enabled by the input model, not bundled provider integrations:

- **Walking-route comparisons:** compare supplied lighting or street-activity observations within a user's detour budget.
- **Preference controls:** let an application adjust factor weights while retaining a fixed eligibility rule.
- **Product scenario evaluation:** compare synthetic observations and policies before connecting real data sources.
- **Provider-independent decision layers:** adapt route alternatives from a chosen routing service into one evaluation contract.

## Policies, scores, and data

- **Hard constraint:** `maxExtraMinutes` excludes routes that exceed the detour from the fastest candidate before any preference scoring. Excluded routes have no score and cannot be recommended.
- **Soft preference:** factor `weight`, `direction` (`higher` or `lower`), and optional `weightOverrides` determine how eligible routes compare. Values are normalized against each factor's bounds; scores are preference-fit scores from 0 to 100, not probabilities or safety assessments.
- **Zero weight:** under the default scoring strategy, ignored factors stay visible as informational observations without changing coverage or decision-relevant missingness. Custom strategies must respect configured weights.
- **Missing observations:** use `null`, or omit a registered factor from that route's context. The SDK reports it as `unknown`; it is never treated as zero. An incomplete eligible route has no score if any positively weighted observation is missing. A recommendation based on another complete eligible route is `provisional`; if no complete route can be compared, status is `insufficient_data` and the recommendation is `null`—except a zero-detour policy selects by shortest duration, then route ID, independently of environmental evidence. Its duration-based recommendation does not imply environmental superiority.
- **Stale observations:** freshness is not part of the SDK input model. If your application considers a value stale, pass `null` to the evaluator and retain freshness/source metadata separately.
- **Determinism:** identical input and strategy produce identical results. Equal scores break by shorter duration, then lexicographic route ID. A zero-detour policy restricts eligibility to shortest-duration routes and breaks ties by route ID, not environmental score.
- **Validation:** malformed input throws an `Error` with a field-specific message. At least one route, unique non-empty route and factor IDs, finite in-bounds observations, positive total factor weight for nonzero-detour preference scoring, and finite non-negative detour limits are required. Missing route contexts are allowed and mean all registered observations are unknown.

See the [SDK contract](docs/sdk-contract.md) for the complete input/output behavior and validation rules.

## Development and demo

```sh
npm ci
npm test
npm run typecheck
npm run build
npm run test:consumer
npm run build:demo
npm run dev
```

The React demo is supporting evidence, not an SDK dependency. Its routes and observations are synthetic. On the main screen, switch between Better Lighting and Shortest Walk; scroll down to compare synthetic scenarios and try the closure, detour, and incomplete-data controls. The demo calls the SDK evaluator and does not generate directions or make real-world safety claims. See the [hackathon browser evidence](docs/hackathon-evidence.md) for recorded verification and its limits.


## Static simulator deployment

Build a standalone, subpath-compatible simulator with `npm run build:demo`; the output is `dist/demo/`. The [deployment guide](docs/RELEASE_CHECKLIST.md) covers GitHub Pages setup and release checks. The SDK build and demo deployment remain separate.

## Documentation

- [SDK contract](docs/sdk-contract.md) — input/output types, validation, and recommendation semantics.
- [Product decisions and case study](docs/PRODUCT_CASE_STUDY.md) — product boundary, milestones and trade-offs.
- [Provider integration example](examples/provider-integration/README.md) · [Release checklist](docs/RELEASE_CHECKLIST.md).
- [Getting started](docs/wiki/Getting-Started.md) · [API reference](docs/wiki/API-Reference.md) · [Concepts](docs/wiki/Concepts.md).
- [Demo and evidence](docs/wiki/Demo-and-Evidence.md) · [Repository audit](docs/REPOSITORY_AUDIT.md) (historical findings; some predate the current CI workflow and successful package checks).

## Known limitations

- The package is not published to npm; build and install the local tarball.
- Route generation, maps, geospatial aggregation, and live observation collection are outside the SDK.
- Observations have no built-in timestamps, provenance, or freshness checks. Hosts must handle those concerns and pass `null` for values they cannot use.
- Custom strategy outputs are validated for structure, numeric bounds and observation consistency. The evaluator cannot prove a custom algorithm is appropriate or reconcile every custom score with its public factor breakdown.
- The default strategy is a weighted normalized comparison, not a learned model or a probability of safety. Outcomes depend on host-defined factors, bounds, and observations.
- The built-in hard constraint is maximum extra duration. Other exclusions, including closures, must be enforced by the host before evaluation.
- The demo uses synthetic data; recorded browser evidence does not establish real-world route quality or production readiness.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, repository structure, validation commands, and pull-request guidance. Bug reports should include a minimal input, expected result, and actual result. Avoid including personal location data.

## License

[MIT](LICENSE).
