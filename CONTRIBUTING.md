# Contributing to Waylit

Start with the [SDK contract](docs/sdk-contract.md) and [architecture](README.md#architecture). Open an issue to discuss changes to public types, scoring semantics, or provider integration boundaries before implementing a large change.

## Local setup

Use Node.js 22 and npm, matching CI.

```sh
git clone https://github.com/HimaniGaur/waylit.git
cd waylit
npm ci
npm run dev
```

The development server runs the React demo with synthetic observations. The SDK itself has no runtime dependency on React.

## Where to work

- `src/sdk/index.ts`: public SDK and default strategy.
- `src/sdk/index.test.ts`: evaluator regression tests.
- `src/ui/`: demo and scenario behavior.
- `tests/consumer/`: public package consumer fixture.
- `docs/sdk-contract.md` and `docs/wiki/`: technical documentation.

## Before opening a pull request

```sh
npm test
npm run typecheck
npm run build
npm run test:consumer
```

These commands match the CI workflow. For SDK behavior changes, include a focused regression test and update the contract and examples together. Keep generated build output and package tarballs out of commits.

Describe the problem, resulting behavior, and checks performed. For demo changes, include screenshots when they help explain the change. Keep provider-specific fetching outside the evaluator and preserve explicit unknown-data handling.

## Reporting issues

Provide a minimal input, expected and actual output, runtime version, and reproduction steps. Use synthetic routes and observations rather than personal location data. Documentation corrections and small examples are welcome.
