# Integrate Waylit into a host route application

This offline example starts from an OSRM-like response shape (duration in seconds and distance in meters) plus independent, route-linked environmental records. It uses invented values and timestamps. It doesn't call OSRM, a municipality, or a business-data provider.

1. Give each candidate a stable host-owned ID, then map provider seconds to Waylit's minutes.
2. Join permitted contextual observations to those IDs. Retain source and timestamp metadata outside the SDK. In this example a record older than one hour is mapped to `null`; real hosts must choose their own freshness policy.
3. Apply hard closures **before** calculating the fastest eligible candidate. The SDK implements the detour budget, not independent closure verification.
4. Call `evaluateRoutes()` with factor definitions, observations and the selected policy.
5. Check `status`, `basis`, `warnings` and `recommendedRouteId` before presenting a recommendation.

Run from the repository root:

```sh
npm ci
npm run test:consumer
```

The consumer smoke test installs the packed SDK into a fresh temporary Node ESM project, compiles this example against the package's exported TypeScript declarations and executes assertions. The example recommends Active streets provisionally (Side streets' lighting is stale); a duration-only policy recommends Direct streets. The closed shortcut is excluded by host code. No navigation, illumination measurement, or safety guarantee is implied.

For use in your own TypeScript application, copy the adaptation pattern, not the synthetic records. Providers and contextual datasets vary in coverage, route ID semantics and licensing; this example is not a maintained provider adapter.
