import { describe, expect, it, vi } from 'vitest'
import { evaluateRoutes, weightedNormalizedScoring, type FactorDefinition, type PreferencePreset, type Route, type RouteContext, type ScoringStrategy } from './index'
import { contexts, factors, presets, routes } from './example'

describe('Waylit SDK', () => {
  it('recommends Route B for lighting and Route A for shortest walk', () => {
    const betterLighting = evaluateRoutes({ routes, contexts, factors, preset: presets[0] })
    const shortestWalk = evaluateRoutes({ routes, contexts, factors, preset: presets[1] })
    expect(betterLighting.recommendedRouteId).toBe('route-b')
    const routeB = betterLighting.routes.find((route) => route.routeId === 'route-b')!
    expect(routeB.score).toBeCloseTo(95)
    expect(routeB.factorResults.find((factor) => factor.factorId === 'lighting')).toMatchObject({ normalizedValue: 0.95, effectiveWeight: 0.75 })
    expect(routeB.factorResults.find((factor) => factor.factorId === 'disruptions')?.normalizedValue).toBe(1)
    expect(betterLighting.routes.find((route) => route.routeId === 'route-c')?.eligible).toBe(false)
    expect(betterLighting.explanation).toContain('Route B had the highest preference score among eligible routes and adds 4 minutes')
    expect(shortestWalk.recommendedRouteId).toBe('route-a')
    expect(shortestWalk.explanation).toContain('Route A was selected as the only route within the zero-minute limit')
  })

  it('accepts a newly registered factor without changing the evaluator', () => {
    const factor: FactorDefinition = { id: 'tree-cover', label: 'Tree cover', weight: 1, direction: 'higher', bounds: { min: 0, max: 100 }, description: 'Canopy along the walk.' }
    const moreContexts = contexts.map((context) => ({ ...context, factors: { ...context.factors, 'tree-cover': context.routeId === 'route-a' ? 100 : 0 } }))
    const preset: PreferencePreset = { id: 'shade', label: 'Shade', description: '', maxExtraMinutes: 8 }
    const result = evaluateRoutes({ routes, contexts: moreContexts, factors: [...factors, factor], preset })
    expect(result.recommendedRouteId).toBe('route-a')
    expect(result.routes[0].factorResults.map((item) => item.factorId)).toContain('tree-cover')
  })

  it('allows preference weights to change the ranking', () => {
    const testRoutes: Route[] = [
      { id: 'dim', name: 'Dim', durationMinutes: 10, description: '' },
      { id: 'bright', name: 'Bright', durationMinutes: 11, description: '' },
    ]
    const testFactors: FactorDefinition[] = [
      { id: 'lighting', label: 'Lighting', weight: 1, direction: 'higher', bounds: { min: 0, max: 100 }, description: 'Street lighting.' },
      { id: 'business', label: 'Business', weight: 1, direction: 'higher', bounds: { min: 0, max: 100 }, description: 'Open businesses.' },
    ]
    const testContexts: RouteContext[] = [
      { routeId: 'dim', factors: { lighting: 10, business: 100 } },
      { routeId: 'bright', factors: { lighting: 100, business: 10 } },
    ]
    expect(evaluateRoutes({ routes: testRoutes, contexts: testContexts, factors: testFactors, preset: { id: 'business', label: 'Business', description: '', maxExtraMinutes: 2, weightOverrides: { lighting: 0.1, business: 1 } } }).recommendedRouteId).toBe('dim')
    expect(evaluateRoutes({ routes: testRoutes, contexts: testContexts, factors: testFactors, preset: { id: 'lighting', label: 'Lighting', description: '', maxExtraMinutes: 2, weightOverrides: { lighting: 1, business: 0.1 } } }).recommendedRouteId).toBe('bright')
  })

  it('leaves incomplete weighted routes unscored and marks the result provisional', () => {
    const partialContexts: RouteContext[] = contexts.map((context) => context.routeId === 'route-b'
      ? { routeId: context.routeId, factors: { 'open-businesses': 11, disruptions: 0 } }
      : context)
    const result = evaluateRoutes({ routes, contexts: partialContexts, factors, preset: presets[0] })
    const routeB = result.routes.find((route) => route.routeId === 'route-b')!
    const lighting = routeB.factorResults.find((factor) => factor.factorId === 'lighting')!
    expect(result.status).toBe('provisional')
    expect(result.recommendedRouteId).toBe('route-a')
    expect(routeB.score).toBeNull()
    expect(routeB.dataCoverage).toBeLessThan(1)
    expect(lighting.status).toBe('unknown')
    expect(lighting.normalizedValue).toBeNull()
    expect(lighting.contribution).toBeNull()
    expect(routeB.missingFactors).toContain('lighting')
  })

  it('returns insufficient_data when no eligible route has complete weighted observations', () => {
    const partialContexts = contexts.map((context) => ({ ...context, factors: { ...context.factors, lighting: null } }))
    const result = evaluateRoutes({ routes, contexts: partialContexts, factors, preset: presets[0] })
    expect(result.status).toBe('insufficient_data')
    expect(result.recommendedRouteId).toBeNull()
  })

  it('enforces maximum detour before invoking the scoring strategy', () => {
    const score = vi.fn(weightedNormalizedScoring.score)
    const strategy: ScoringStrategy = { id: 'count-calls', score }
    const result = evaluateRoutes({ routes, contexts, factors, preset: { ...presets[0], maxExtraMinutes: 3 } }, strategy)
    expect(score).toHaveBeenCalledTimes(1)
    expect(result.routes.find((route) => route.routeId === 'route-b')).toMatchObject({ eligible: false, score: null, factorResults: [] })
    expect(result.routes.find((route) => route.routeId === 'route-c')?.exclusionReasons).not.toHaveLength(0)
  })

  it('rejects invalid inputs with field-specific errors', () => {
    const input = { routes, contexts, factors, preset: presets[0] }
    expect(() => evaluateRoutes({ ...input, factors: factors.map((factor) => ({ ...factor, weight: 0 })), preset: { ...presets[0], weightOverrides: { lighting: 0, 'open-businesses': 0, disruptions: 0 } } })).toThrow(/weight/i)
    expect(() => evaluateRoutes({ ...input, factors: [{ ...factors[0], bounds: { min: 2, max: 2 } }] })).toThrow(/bounds/i)
    expect(() => evaluateRoutes({ ...input, routes: [{ ...routes[0], durationMinutes: Number.NaN }], contexts: [] })).toThrow(/duration/i)
    expect(() => evaluateRoutes({ ...input, contexts: [{ routeId: 'route-a', factors: { lighting: Number.NaN } }, ...contexts.slice(1)] })).toThrow(/value/i)
    expect(() => evaluateRoutes({ ...input, contexts: [{ routeId: 'route-a', factors: { unregistered: 1 } }, ...contexts.slice(1)] })).toThrow(/unknown factor/i)
    expect(() => evaluateRoutes({ ...input, preset: { ...presets[0], weightOverrides: { unknown: 1 } } })).toThrow(/override/i)
    expect(() => evaluateRoutes({ ...input, factors: [null as unknown as FactorDefinition] })).toThrow(/factor definition/i)
    expect(() => evaluateRoutes({ ...input, factors: [{ ...factors[0], bounds: null as unknown as FactorDefinition['bounds'] }] })).toThrow(/bounds/i)
    expect(() => evaluateRoutes({ ...input, routes: [] })).toThrow(/at least one route/i)
    expect(() => evaluateRoutes({ ...input, routes: [routes[0], routes[0]] })).toThrow(/route ID/i)
    expect(() => evaluateRoutes({ ...input, contexts: [contexts[0], contexts[0]] })).toThrow(/duplicate context/i)
    expect(() => evaluateRoutes({ ...input, preset: { ...presets[0], maxExtraMinutes: Number.POSITIVE_INFINITY } })).toThrow(/maxExtraMinutes/i)
    expect(() => evaluateRoutes({ ...input, preset: { ...presets[0], weightOverrides: null as unknown as PreferencePreset['weightOverrides'] } })).toThrow(/weightOverrides/i)
    expect(() => evaluateRoutes({ ...input, contexts: [{ routeId: 'route-a', factors: { lighting: -1 } }, ...contexts.slice(1)] })).toThrow(/value/i)
    expect(() => evaluateRoutes({ ...input, contexts: [{ routeId: 'route-a', factors: { lighting: Number.POSITIVE_INFINITY } }, ...contexts.slice(1)] })).toThrow(/value/i)
    expect(() => evaluateRoutes({ ...input, factors: [factors[0], factors[0]] })).toThrow(/factor ID/i)
  })

  it('breaks exact score ties by duration and then route ID deterministically', () => {
    const tiedRoutes: Route[] = [
      { id: 'route-z', name: 'Route Z', durationMinutes: 12, description: '' },
      { id: 'route-a', name: 'Route A', durationMinutes: 13, description: '' },
    ]
    const tiedContexts: RouteContext[] = tiedRoutes.map((route) => ({ routeId: route.id, factors: { lighting: 1 } }))
    const tiedFactors = [factors[0]]
    const preset = { id: 'tie', label: 'Tie', description: '', maxExtraMinutes: 2 }
    const result = evaluateRoutes({ routes: tiedRoutes, contexts: tiedContexts, factors: tiedFactors, preset })
    expect(result.recommendedRouteId).toBe('route-z')

    const sameDurationRoutes = tiedRoutes.map((route) => ({ ...route, durationMinutes: 12 }))
    const sameDurationContexts: RouteContext[] = sameDurationRoutes.map((route) => ({ routeId: route.id, factors: { lighting: 1 } }))
    const lexicalResult = evaluateRoutes({ routes: sameDurationRoutes, contexts: sameDurationContexts, factors: tiedFactors, preset })
    expect(lexicalResult.recommendedRouteId).toBe('route-a')
    expect(evaluateRoutes({ routes: sameDurationRoutes, contexts: sameDurationContexts, factors: tiedFactors, preset })).toEqual(lexicalResult)
  })
})

describe('scoring strategy result validation', () => {
  type StrategyResult = ReturnType<ScoringStrategy['score']>
  const input = { routes, contexts, factors, preset: presets[0] }
  const withResult = (transform: (result: StrategyResult) => unknown): ScoringStrategy => ({
    id: 'custom-test',
    score: (scoringInput) => transform(weightedNormalizedScoring.score(scoringInput)) as StrategyResult,
  })
  const withObservedField = (field: string, value: unknown) => withResult((result) => ({
    ...result,
    observedFactors: [{ ...result.observedFactors[0], [field]: value }, ...result.observedFactors.slice(1)],
  }))

  it('accepts a nonlinear strategy without forcing default score or contribution reconciliation', () => {
    const strategy: ScoringStrategy = {
      id: 'nonlinear',
      score(scoringInput) {
        const result = weightedNormalizedScoring.score(scoringInput)
        return {
          ...result,
          score: scoringInput.route.id === 'route-a' ? 100 : 0,
          observedFactors: result.observedFactors.map((factor) => ({ ...factor, contribution: -2 })),
        }
      },
    }
    const result = evaluateRoutes(input, strategy)
    expect(result.recommendedRouteId).toBe('route-a')
    expect(result.routes[0].score).toBe(100)
    expect(result.routes[1].score).toBe(0)
  })

  it('preserves null scores and allows non-exhaustive factor lists', () => {
    const result = evaluateRoutes(input, withResult((result) => ({
      score: null,
      observedFactors: result.observedFactors.slice(0, 1),
      missingFactors: [],
    })))
    expect(result.status).toBe('insufficient_data')
    expect(result.routes[0].score).toBeNull()
    expect(result.routes[0].missingFactors).toEqual(['open-businesses', 'disruptions'])
    const completeNull = evaluateRoutes(input, withResult((result) => ({ ...result, score: null })))
    expect(completeNull.routes[0]).toMatchObject({ score: null, dataCoverage: 1, missingFactors: [] })
  })

  it.each([NaN, Infinity, -Infinity, -0.01, 100.01, '50', undefined])('rejects invalid score %s', (score) => {
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, score })))).toThrow(/custom-test.*route-a.*score/i)
  })

  it.each([null, undefined, [], 42])('rejects malformed result %s', (value) => {
    expect(() => evaluateRoutes(input, withResult(() => value))).toThrow(/result object/i)
  })

  it('rejects malformed factor arrays and entries', () => {
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, observedFactors: null })))).toThrow(/observedFactors/)
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, missingFactors: {} })))).toThrow(/missingFactors/)
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, observedFactors: [null] })))).toThrow(/observed factor.*object/i)
  })

  it('rejects unknown or duplicate IDs in either factor list and overlapping lists', () => {
    expect(() => evaluateRoutes(input, withObservedField('factorId', 'unregistered'))).toThrow(/unknown observed factor/i)
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, observedFactors: [...result.observedFactors, result.observedFactors[0]] })))).toThrow(/duplicate observed factor/i)
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, missingFactors: ['unregistered'] })))).toThrow(/unknown missing factor/i)
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, observedFactors: [], missingFactors: ['lighting', 'lighting'] })))).toThrow(/duplicate missing factor/i)
    expect(() => evaluateRoutes(input, withResult((result) => ({ ...result, missingFactors: ['lighting'] })))).toThrow(/both observed and missing/i)
  })

  it('rejects observed values inconsistent with the input, including unknown observations', () => {
    expect(() => evaluateRoutes(input, withObservedField('value', 0.9))).toThrow(/value.*lighting.*context observation/i)
    expect(() => evaluateRoutes(input, withObservedField('value', NaN))).toThrow(/value.*lighting/i)
    const unknownInput = { ...input, contexts: contexts.map((context) => ({ ...context, factors: { ...context.factors, lighting: null } })) }
    const fabricated = withResult((result) => ({
      ...result,
      observedFactors: [...result.observedFactors, { factorId: 'lighting', label: 'Lighting', value: 0.5, normalizedValue: 0.5, weight: 0.75, contribution: 37.5 }],
      missingFactors: [],
    }))
    expect(() => evaluateRoutes(unknownInput, fabricated)).toThrow(/value.*lighting.*context observation/i)
  })

  it.each([NaN, Infinity, -Infinity, -0.01, 1.01, '0.5'])('rejects invalid normalizedValue %s', (value) => {
    expect(() => evaluateRoutes(input, withObservedField('normalizedValue', value))).toThrow(/normalizedValue.*lighting/i)
  })

  it.each([NaN, Infinity, -Infinity, '20', undefined])('rejects malformed contribution %s', (value) => {
    expect(() => evaluateRoutes(input, withObservedField('contribution', value))).toThrow(/contribution.*lighting/i)
  })

  it.each([NaN, Infinity, -1, '1'])('rejects malformed weight %s', (value) => {
    expect(() => evaluateRoutes(input, withObservedField('weight', value))).toThrow(/weight.*lighting/i)
  })

  it('rejects malformed labels', () => {
    expect(() => evaluateRoutes(input, withObservedField('label', null))).toThrow(/label.*lighting/i)
  })

  it('propagates the original strategy exception unchanged', () => {
    const failure = new Error('strategy failed')
    const strategy: ScoringStrategy = { id: 'throwing', score() { throw failure } }
    let caught: unknown
    try {
      evaluateRoutes(input, strategy)
    } catch (error) {
      caught = error
    }
    expect(caught).toBe(failure)
  })

  it('keeps the default result valid when only zero-weight observations are present', () => {
    const preset = { ...presets[0], weightOverrides: { lighting: 1, 'open-businesses': 0, disruptions: 0 } }
    const incomplete = { routeId: 'route-a', factors: { lighting: null, 'open-businesses': 2, disruptions: 1 } }
    const raw = weightedNormalizedScoring.score({ route: routes[0], context: incomplete, factors, preset })
    expect(raw.score).toBeNull()
    expect(raw.observedFactors.every((factor) => factor.contribution === 0)).toBe(true)
    const result = evaluateRoutes({ routes: [routes[0]], contexts: [incomplete], factors, preset })
    expect(result.status).toBe('insufficient_data')
    expect(result.routes[0]).toMatchObject({ score: null, dataCoverage: 0, missingFactors: ['lighting'] })
  })

  it('keeps full default scores in range despite floating-point overshoot', () => {
    const fullFactors = Array.from({ length: 9 }, (_, index) => ({ ...factors[0], id: `factor-${index}`, weight: 1 }))
    const fullContext = { routeId: routes[0].id, factors: Object.fromEntries(fullFactors.map((factor) => [factor.id, 1])) }
    const result = evaluateRoutes({ routes: [routes[0]], contexts: [fullContext], factors: fullFactors, preset: presets[1] })
    expect(result.routes[0].score).toBe(100)
  })
})

describe('duration and zero-weight policy', () => {
  it('keeps zero-weight unknowns informational and independent of score, coverage and status', () => {
    const preset = { ...presets[0], weightOverrides: { lighting: 1, 'open-businesses': 0, disruptions: 0 } }
    const partial = contexts.map(({ routeId, factors }) => ({ routeId, factors: { lighting: factors.lighting } }))
    const complete = evaluateRoutes({ routes, contexts, factors, preset })
    const result = evaluateRoutes({ routes, contexts: partial, factors, preset })
    expect(result.recommendedRouteId).toBe(complete.recommendedRouteId)
    expect(result.status).toBe('recommended')
    expect(result.warnings).toEqual(complete.warnings)
    for (const route of result.routes.filter((route) => route.eligible)) {
      expect(route.score).toBe(complete.routes.find((item) => item.routeId === route.routeId)?.score)
      expect(route.dataCoverage).toBe(1)
      expect(route.missingFactors).toEqual([])
      expect(route.factorResults.find((item) => item.factorId === 'open-businesses')).toMatchObject({
        status: 'unknown', value: null, effectiveWeight: 0, contribution: null,
      })
      expect(route.explanation).not.toContain('unknown')
    }
  })

  it('breaks fastest-duration ties by route ID regardless of environmental scores and input order', () => {
    const tiedRoutes = [{ ...routes[1], durationMinutes: 12 }, routes[0], routes[2]]
    const input = { routes: tiedRoutes, contexts, factors, preset: presets[1] }
    const result = evaluateRoutes(input)
    expect(result.routes.find((route) => route.routeId === 'route-b')!.score!).toBeGreaterThan(result.routes[1].score!)
    expect(result).toMatchObject({ recommendedRouteId: 'route-a', status: 'recommended', basis: 'shortest_duration' })
    expect(result.explanation).toContain('by route ID among routes tied for shortest duration')
    expect(evaluateRoutes({ ...input, routes: [...tiedRoutes].reverse() }).recommendedRouteId).toBe('route-a')
  })

  it('keeps the same duration selection when the fastest route has no environmental data', () => {
    const tied = [{ ...routes[1], durationMinutes: 12 }, routes[0]]
    const result = evaluateRoutes({ routes: tied, contexts: [contexts[1]], factors, preset: presets[1] })
    expect(result).toMatchObject({ recommendedRouteId: 'route-a', status: 'recommended', basis: 'shortest_duration' })
    expect(result.routes.find((route) => route.routeId === 'route-a')?.score).toBeNull()
    expect(result.warnings.join(' ')).toContain('does not change the duration-only selection')
  })

  it('supports a pure duration policy with all-zero weights or no factors, without invoking a custom strategy', () => {
    const zero = factors.map((factor) => ({ ...factor, weight: 0 }))
    const strategy = { id: 'not-called', score: vi.fn(weightedNormalizedScoring.score) }
    const result = evaluateRoutes({ routes, contexts, factors: zero, preset: presets[1] }, strategy)
    expect(result).toMatchObject({ recommendedRouteId: 'route-a', status: 'recommended', basis: 'shortest_duration' })
    expect(result.routes[0]).toMatchObject({ score: null, dataCoverage: 0, missingFactors: [] })
    expect(result.routes[0].factorResults.every((factor) => factor.effectiveWeight === 0)).toBe(true)
    expect(strategy.score).not.toHaveBeenCalled()
    expect(evaluateRoutes({ routes, contexts: [], factors: [], preset: presets[1] }).recommendedRouteId).toBe('route-a')
    expect(() => evaluateRoutes({ routes, contexts: [], factors: [], preset: { ...presets[1], maxExtraMinutes: 5 } })).toThrow(/weight/i)
  })

  it('distinguishes a strategy declining to score from missing observations', () => {
    const strategy: ScoringStrategy = {
      id: 'abstain',
      score: (input) => ({ ...weightedNormalizedScoring.score(input), score: null }),
    }
    const result = evaluateRoutes({ routes, contexts, factors, preset: presets[0] }, strategy)
    expect(result.status).toBe('insufficient_data')
    expect(result.warnings.join(' ')).toContain('scoring strategy returned no score')
    expect(result.warnings.join(' ')).not.toContain('missing positively weighted observations')
    expect(result.routes[0].explanation).toContain('strategy did not return a score')
  })
})
