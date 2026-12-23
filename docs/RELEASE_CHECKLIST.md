# SDK and simulator release checklist

## Local verification

Use Node.js 22 (CI baseline) and npm. Run:

```sh
npm ci
npm test
npm run typecheck
npm run build
npm run test:consumer
npm run build:demo
npm pack --dry-run
```

The consumer smoke test packs the SDK, verifies its contents, installs it into a fresh external Node ESM consumer, type-checks the imports, and runs both the basic example and the provider-shaped example. No actual npm publication occurs.

### Optional rendered-browser regression test

The browser test uses Python Playwright and Chromium if already available in the testing environment; it does not add any npm or SDK dependencies. Build with `npm run build:demo`, then run `python tests/browser/smoke.py` from the repository root. Set `WAYLIT_CHROME` to an existing Chromium executable if Playwright does not have its own browser installed.

It serves the static bundle under `/waylit/` and verifies the interactive preset, detour, closure, stale observation and shortest-only flows at desktop and mobile-sized viewports. It fails on page errors or failed HTTP responses. This does not verify a live deployment.

## GitHub Pages simulator

The demo is a self-contained Vite static build under `dist/demo/` with relative asset URLs, so it can be served at a GitHub Pages repository subpath. It contains synthetic demonstration records, not live route advice.

1. In repository **Settings → Pages**, select **GitHub Actions** as the source. Confirm the repository is eligible for Pages and the user wants the demo public.
2. Merge reviewed changes into `main`.
3. In **Actions → Deploy simulator**, run the workflow from `main`. The deployment job publishes only the demo artifact, after tests and type checking.
4. Check the deployment environment's returned URL, open it, and verify the preset, detour, closure and stale-data flows.
5. Add the confirmed live URL to the repository and portfolio; do not claim deployment before it succeeds.

Locally, serve the demo with `npx vite preview --outDir dist/demo` (or any static HTTP server); test on a subpath to check relative asset loading.

## Publication gate — not yet published

- [ ] Verify the CI run for the exact remote revision.
- [ ] Confirm license, contributor attribution and package ownership/name availability.
- [ ] Confirm supported runtime and packaging metadata; review the packed file list.
- [ ] Review the scoring contract and documented behavior changes with maintainers.
- [ ] Have at least one independent developer try the quickstart.
- [ ] Choose version and tag; obtain explicit authorization for any npm or GitHub release publication.
- [ ] Publish only after the above, then validate install from the registry in a clean project.

The package is an early SDK prototype. The user controls the publication decision; no npm publish step is included. Environmental observation accuracy and safety are not established by the tests.
