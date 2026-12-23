# Waylit — route evaluation beyond the shortest path

## Problem and hypothesis

Routing providers can generate candidate routes, but a host application may want to compare them using its own environmental context and user preferences. Waylit explores whether a small reusable evaluation layer reduces the need to implement that logic separately. Demand for the SDK has not yet been validated with external developers.

The target adopter is a developer of a walking, travel or mobility experience. Walkers benefit from transparent comparisons without being asked to crowdsource data or trust unsupported safety probabilities.

## Product decisions

| Decision | Why | Trade-off |
|---|---|---|
| SDK, not another navigation app | Reuse established routing providers and focus on evaluating existing alternatives. | Hosts must obtain and adapt permitted data. |
| Provider-neutral inputs | Avoid tying the evaluator to one provider or frontend. | Adapters, geospatial joining, freshness and provenance remain host responsibilities. |
| Configurable factors | Developers can add observations without changing the ranking engine. | The result depends on meaningful bounds and weights. |
| Eligibility before scoring | A mandatory detour limit cannot be offset by a high preference score. | Other constraints, including closures, must be applied by hosts. |
| Explicit unknowns | Do not turn unknown environmental observations into zero or favorable evidence. | Some routes cannot receive a complete preference score. |
| Validate extension output | Catch malformed custom strategies without requiring the default algorithm. | Validity of shape and range is not proof of mathematical or real-world correctness. |
| Weight zero means informational | Default scoring and decision-relevant missingness should ignore unused factors. | Custom strategies must honor weights; factor-level unknowns remain visible. |
| Duration-only means duration | Zero detour selects the shortest candidate and stable route ID, independent of environmental scores. | Tied routes are not ranked by environmental preference; scores are informational only. |

## Implementation and evidence

- TypeScript evaluator with an independent ESM package entry point; React demonstration imports the same core.
- Unit tests, declaration compilation, distribution builds and an isolated consumer smoke check exercise the SDK.
- A runnable provider-shaped example demonstrates route units, stale observations and host-defined exclusion before evaluation, with synthetic inputs.
- The demo shows preference changes, detour boundaries, closure and stale-data scenarios.

See [historical hackathon evidence](hackathon-evidence.md) for the original testing workflow and [release checklist](RELEASE_CHECKLIST.md) for current verification. No live provider integration, adoption metrics, measured user benefit or route-safety assessment has been established. This is an open-source project built from a collaborative hackathon, not a production navigation system.

## Next validation milestone

Ask two external application developers to run the packed example without assistance. Observe time to first successful evaluation, failures during integration, and whether their existing data can be adapted with the provided contract. Then prioritize adapter work or publishing based on concrete friction rather than adding more generic scoring features.
