import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import type { UseQueryEntry, UseQueryEntryNodeValueSerialized } from './query-store'
import { useQueryCache } from './query-store'
import { USE_QUERY_DEFAULTS } from './query-options'
import { flushPromises, mount } from '@vue/test-utils'
import { computed, createApp, defineComponent, effectScope, nextTick, watch } from 'vue'
import { useQuery } from './use-query'
import { PiniaColada } from './pinia-colada'
import { mockConsoleError, mockWarn } from '@posva/test-utils'

describe('Query Cache store', () => {
  let app!: ReturnType<typeof createApp>
  beforeEach(() => {
    vi.clearAllTimers()
    vi.useFakeTimers()
    const pinia = createPinia()
    app = createApp({})
    app.use(pinia)
    setActivePinia(pinia)
  })
  afterEach(async () => {
    // clear all gc timers to avoid log polluting across tests
    await vi.runAllTimersAsync()
    vi.restoreAllMocks()
  })

  mockConsoleError()
  mockWarn()

  it('should not trigger too often', async () => {
    const queryCache = useQueryCache()
    queryCache.setQueryData(['a', 0], 'a0')
    queryCache.setQueryData(['a', 1], 'a1')

    const spy = vi.fn()
    const stop = watch(() => queryCache.getQueryData(['a', 0]), spy, { flush: 'sync' })
    expect(spy).toHaveBeenCalledTimes(0)
    queryCache.setQueryData(['a', 0], 'a1')
    expect(spy).toHaveBeenCalledTimes(1)
    queryCache.setQueryData(['a', 1], 'a2')
    expect(spy).toHaveBeenCalledTimes(1)
    queryCache.setQueryData(['a', 0], 'a2')
    expect(spy).toHaveBeenCalledTimes(2)

    stop()
  })

  describe('filter queries', () => {
    function createEntries(keys: UseQueryEntry['key'][]) {
      const queryCache = useQueryCache()
      for (const key of keys) {
        queryCache.ensure({
          ...USE_QUERY_DEFAULTS,
          key,
          query: async () => 'ok',
        })
      }
    }

    it('filters based on key', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      expect(queryCache.getEntries({ key: ['a'] })).toHaveLength(2)
      expect(queryCache.getEntries({ key: ['b'] })).toHaveLength(1)
      expect(queryCache.getEntries({ key: ['c'] })).toHaveLength(0)
      expect(queryCache.getEntries({ key: ['a', 'a'] })).toHaveLength(1)
      expect(queryCache.getEntries({ key: ['a', 'b'] })).toHaveLength(0)
      expect(queryCache.getEntries({ key: ['a', 'a', 'a'] })).toHaveLength(0)
      expect(queryCache.getEntries({ key: ['a', 'a'] })).toMatchObject([{ key: ['a', 'a'] }])
    })

    // https://github.com/posva/pinia-colada/issues/149
    it('filters partial matches on keys', () => {
      const k_1 = [
        '__ORPC__',
        ['planet', 'list', 'infinite'],
        { type: 'query', input: { keyword: 'abc', limit: 9 } },
      ]
      const k_2 = [
        '__ORPC__',
        ['planet', 'list', 'infinite'],
        { type: 'query', input: { keyword: 'other', limit: 9 } },
      ]

      const queryCache = useQueryCache()
      queryCache.setQueryData(k_1, 'abc')
      queryCache.setQueryData(k_2, 'other')

      expect(queryCache.getEntries({ key: ['__ORPC__', ['planet']] })).toHaveLength(2)
      expect(queryCache.getEntries({ key: ['__ORPC__', ['planet'], {}] })).toHaveLength(2)
      expect(queryCache.getEntries({ key: ['__ORPC__', ['planet', 'nope']] })).toHaveLength(0)

      expect(
        queryCache.getEntries({ key: ['__ORPC__', ['planet'], { type: 'query' }] }),
      ).toHaveLength(2)
      expect(
        queryCache.getEntries({ key: ['__ORPC__', ['planet'], { type: 'query', input: {} }] }),
      ).toHaveLength(2)
      expect(
        queryCache.getEntries({
          key: ['__ORPC__', ['planet'], { type: 'query', input: { keyword: 'abc' } }],
        }),
      ).toHaveLength(1)
      expect(
        queryCache.getEntries({
          key: ['__ORPC__', ['planet'], { type: 'query', input: { limit: 9 } }],
        }),
      ).toHaveLength(2)
    })

    it('filters based on exact key', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      expect(queryCache.getEntries({ exact: true, key: ['a'] })).toHaveLength(1)
      expect(queryCache.getEntries({ exact: true, key: ['a', 'a'] })).toMatchObject([
        { key: ['a', 'a'] },
      ])
    })

    it('returns nothing if exact but no key', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      // @ts-expect-error: not valid in TS
      expect(queryCache.getEntries({ exact: true })).toHaveLength(0)
    })

    it('filters based on predicate', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      expect(queryCache.getEntries({ predicate: (entry) => entry.key[0] === 'a' })).toHaveLength(2)
    })

    it('filters based on predicate and key', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      const predicate = vi.fn(() => true)
      expect(queryCache.getEntries({ key: ['a'], predicate })).toHaveLength(2)
      expect(predicate).toHaveBeenCalledTimes(2)
    })

    it('filters based on stale', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b']])
      queryCache.setQueryData(['a'], 'ok')

      expect(queryCache.getEntries({ stale: true })).toMatchObject([{ key: ['b'] }])
      expect(queryCache.getEntries({ stale: false })).toMatchObject([{ key: ['a'] }])
    })

    it('filters based on active', () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b']])
      const [entry] = queryCache.getEntries({ key: ['a'] })
      const scope = effectScope()
      queryCache.track(entry!, scope)

      expect(queryCache.getEntries({ active: true })).toMatchObject([{ key: ['a'] }])
      expect(queryCache.getEntries({ active: false })).toMatchObject([{ key: ['b'] }])

      queryCache.untrack(entry!, scope)
      scope.stop()
    })

    it('filters based on status', async () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      expect(queryCache.getEntries({ status: 'error' })).toHaveLength(0)
      expect(queryCache.getEntries({ status: 'success' })).toHaveLength(0)
      expect(queryCache.getEntries({ status: 'pending' })).toHaveLength(3)
      queryCache.getEntries({ status: 'pending' }).forEach((entry) => {
        queryCache.refresh(entry)
      })
      await flushPromises()
      expect(queryCache.getEntries({ status: 'error' })).toHaveLength(0)
      expect(queryCache.getEntries({ status: 'success' })).toHaveLength(3)
      expect(queryCache.getEntries({ status: 'pending' })).toHaveLength(0)
    })

    it('filters based on multiple statuses', async () => {
      const queryCache = useQueryCache()
      createEntries([['a'], ['b'], ['a', 'a']])
      expect(
        queryCache.getEntries({
          status: 'pending',
          predicate(entry) {
            return entry.key[0] === 'a'
          },
        }),
      ).toHaveLength(2)

      expect(
        queryCache.getEntries({
          status: 'success',
          predicate(entry) {
            return entry.key[0] === 'a'
          },
        }),
      ).toHaveLength(0)
    })
  })

  it('creates a query entry when setting the data if it does not exist', () => {
    const queryCache = useQueryCache()
    queryCache.setQueryData(['a'], 'ok')
    const [entry] = queryCache.getEntries({ key: ['a'] })
    expect(entry).toBeDefined()
    if (!entry) throw new Error('ko')
    expect(entry.state.value.data).toBe('ok')
  })

  it('can remove an entry without removing the children', () => {
    const queryCache = useQueryCache()
    queryCache.setQueryData(['a', 'b', 'c'], 'abc')
    queryCache.setQueryData(['a', 'b', 'd'], 'abd')
    queryCache.setQueryData(['a', 'b'], 'ab')
    const [entry] = queryCache.getEntries({ key: ['a', 'b'], exact: true })
    expect(entry).toBeDefined()
    queryCache.remove(entry!)
    expect(queryCache.getEntries({ key: ['a', 'b', 'c'] })).toHaveLength(1)
  })

  it('warns when removing an active query entry', () => {
    const queryCache = useQueryCache()
    const activeEntry = queryCache.ensure({ key: ['active'], query: async () => 'active' })
    const inactiveEntry = queryCache.ensure({ key: ['inactive'], query: async () => 'inactive' })
    const scope = effectScope()
    queryCache.track(activeEntry, scope)

    queryCache.remove(inactiveEntry)
    expect('[PINIA_COLADA_R0010]').not.toHaveBeenWarned()

    queryCache.remove(activeEntry)
    expect('[PINIA_COLADA_R0010]').toHaveBeenWarnedTimes(1)
    expect(queryCache.get(['active'])).toBeUndefined()

    queryCache.untrack(activeEntry, scope)
    scope.stop()
  })

  it('warns when removing an entry used only by disabled consumers', () => {
    const queryCache = useQueryCache()
    const entry = queryCache.ensure({ key: ['key'], query: async () => 'ok' })
    const consumer = { owner: effectScope(), enabled: () => false }
    queryCache.track(entry, consumer)

    queryCache.remove(entry)
    expect('[PINIA_COLADA_R0010]').toHaveBeenWarnedTimes(1)

    queryCache.untrack(entry, consumer)
  })

  it('removing entries is reactive', async () => {
    const pinia = createPinia()
    const wrapper = mount(
      {
        setup() {
          const queryCache = useQueryCache()
          const entry = computed(() => queryCache.get(['a']))
          return {
            entry,
          }
        },
        template: `<div>{{ entry?.keyHash }}:{{ entry?.state.value.data }}</div>`,
      },
      {
        global: {
          plugins: [pinia, PiniaColada],
        },
      },
    )

    const queryCache = useQueryCache(pinia)
    expect(wrapper.text()).toBe(':')
    queryCache.setQueryData(['a'], 0)
    await nextTick()
    expect(wrapper.text()).toBe('["a"]:0')

    queryCache.getEntries({ key: ['a'] }).forEach((entry) => {
      queryCache.remove(entry)
    })
    await nextTick()
    expect(wrapper.text()).toBe(':')
  })

  it('can get an individual entry', () => {
    const queryCache = useQueryCache()
    queryCache.setQueryData(['a', 'b', 'c'], 'abc')
    expect(queryCache.get(['a', 'b', 'c'])).toBeDefined()
  })

  it('sets the data of multiple entries with setQueriesData', () => {
    const queryCache = useQueryCache()
    queryCache.setQueryData(['a', 'b', 'c'], 'abc')
    queryCache.setQueryData(['a', 'b', 'd'], 'abd')
    queryCache.setQueryData(['a', 'b'], 'ab')
    queryCache.setQueriesData<string>({ key: ['a', 'b'] }, (data) => `!${data ?? 'empty'}`)
    expect(queryCache.getQueryData(['a', 'b'])).toBe('!ab')
    expect(queryCache.getQueryData(['a', 'b', 'c'])).toBe('!abc')
    expect(queryCache.getQueryData(['a', 'b', 'd'])).toBe('!abd')
  })

  describe('plugins', () => {
    it('triggers the create hook once when creating data', () => {
      const pinia = getActivePinia()!
      const queryCache = useQueryCache(pinia)
      const onActionCreate = vi.fn()
      queryCache.$onAction((action) => {
        if (action.name === 'create') {
          onActionCreate(action)
        }
      })
      expect(onActionCreate).toHaveBeenCalledTimes(0)

      const options = {
        key: ['key'],
        query: async () => 42,
      }

      // the app allows inject and avoid warnings
      const app = createApp({})
      app.use(pinia)
      app.runWithContext(() => {
        useQuery(options)
        useQuery(options)
      })
      expect(onActionCreate).toHaveBeenCalledTimes(1)
    })
  })

  it('warns once when used before Pinia is installed', () => {
    setActivePinia(createPinia())
    useQueryCache()
    setActivePinia(createPinia())
    useQueryCache()

    expect('[PINIA_COLADA_R0001] useQueryCache()').toHaveBeenWarnedTimes(1)
    expect('inject() can only be used inside setup()').toHaveBeenWarned()
  })

  it.each(['refresh', 'fetch'] as const)(
    'rejects %s for seeded data without a query function',
    async (method) => {
      const cache = useQueryCache()
      cache.setQueryData(['todos'], ['Buy milk'])
      const [entry] = cache.getEntries({ key: ['todos'] })

      await expect(cache[method](entry!)).rejects.toThrowError()
      expect('[PINIA_COLADA_R0004]').toHaveBeenWarnedTimes(1)
    },
  )

  it('warns if the user directly sets the cache', async () => {
    const queryCache = useQueryCache()
    queryCache.caches = new Map()
    // let the watcher trigger then check for the warning
    await nextTick()
    expect('The query cache cannot be directly set').toHaveBeenErrored()
  })

  // https://github.com/posva/pinia-colada/issues/460#issuecomment-3748693544
  it('garbage collects prefetched queries with no observers', async () => {
    const queryCache = useQueryCache()

    const entry = queryCache.ensure({
      key: ['prefetch-gc'],
      query: async () => 'prefetched',
      gcTime: 1000,
    })

    // prefetch the query
    await queryCache.refresh(entry)

    expect(queryCache.getEntries({ key: ['prefetch-gc'] })).toHaveLength(1)

    // advance time past gcTime
    vi.advanceTimersByTime(1000)
    expect(queryCache.getEntries({ key: ['prefetch-gc'] })).toHaveLength(0)
  })

  it('finishes an untracked fetch that publishes intermediate data', async () => {
    const queryCache = useQueryCache()
    const key = ['untracked-stream']
    const entry = queryCache.ensure({
      key,
      gcTime: false,
      query: async ({ signal }) => {
        await Promise.resolve()
        queryCache.setQueryData(key, 'chunk')
        signal.throwIfAborted()
        return 'complete'
      },
    })

    await expect(queryCache.fetch(entry)).resolves.toMatchObject({
      status: 'success',
      data: 'complete',
      error: null,
    })
    expect(queryCache.getQueryData(key)).toBe('complete')
  })

  // https://github.com/posva/pinia-colada/issues/620
  it('keeps asyncStatus loading when a canceled request settles after a refetch', async () => {
    const queryCache = useQueryCache()

    const firstDefer = Promise.withResolvers<string>()
    const secondDefer = Promise.withResolvers<string>()
    const querySpy = vi.fn(async () => 'NEVER REACHED')
    const entry = queryCache.ensure<string>({
      ...USE_QUERY_DEFAULTS,
      key: ['refetch-async-status'],
      query: querySpy,
    })

    querySpy.mockImplementationOnce(() => firstDefer.promise)
    const firstCall = queryCache.fetch(entry).catch(() => {})
    expect(entry.asyncStatus.value).toBe('loading')

    // refetch cancels the first request and starts a second one
    querySpy.mockImplementationOnce(() => secondDefer.promise)
    const secondCall = queryCache.fetch(entry)
    expect(entry.asyncStatus.value).toBe('loading')

    // the canceled first request settles late, it must not reset the status
    firstDefer.resolve('first')
    await firstCall
    expect(entry.asyncStatus.value).toBe('loading')

    secondDefer.resolve('second')
    await secondCall
    expect(entry.asyncStatus.value).toBe('idle')
    expect(entry.state.value.data).toBe('second')
  })

  // https://github.com/posva/pinia-colada/issues/461
  it('does not abort settled queries during garbage collection', async () => {
    const queryCache = useQueryCache()
    const abortSpy = vi.fn()

    const entry = queryCache.ensure({
      key: ['settled-query-gc'],
      query: async ({ signal }) => {
        signal.addEventListener('abort', abortSpy)
        return 'data'
      },
      gcTime: 1000,
    })

    // No tracking — deps.size stays 0, so setEntryState → scheduleGarbageCollection
    // will enter the abort path when the query resolves in .then() (before .finally()
    // clears entry.pending)
    const promise = queryCache.refresh(entry)
    await flushPromises()
    await promise.catch(() => {})

    // The abort signal should NOT have been called for a settled query
    expect(abortSpy).toHaveBeenCalledTimes(0)
    expect(entry.state.value.data).toBe('data')
  })

  it('does not remove a newer entry for the same key when a removed entry settles late', async () => {
    const queryCache = useQueryCache()
    const late = Promise.withResolvers<string>()
    const query = vi.fn(async () => 'fresh')

    let refetch!: () => Promise<unknown>
    const Child = defineComponent({
      render: () => null,
      setup() {
        const q = useQuery({ key: ['late-settle'], query, gcTime: 1000 })
        refetch = q.refetch
        return {}
      },
    })
    const mountChild = () => mount(Child, { global: { plugins: [getActivePinia()!, PiniaColada] } })

    const wrapper = mountChild()
    await flushPromises()

    // A refetch keeps the success status, so garbage collection doesn't abort it.
    query.mockImplementationOnce(() => late.promise)
    const lateCall = refetch()
    await flushPromises()
    // unmount schedules GC for the entry with a pending refetch
    wrapper.unmount()
    await flushPromises()
    vi.advanceTimersByTime(1000)
    expect(queryCache.get(['late-settle'])).toBeUndefined()

    const wrapper2 = mountChild()
    await flushPromises()
    const newEntry = queryCache.get(['late-settle'])
    expect(newEntry?.state.value.data).toBe('fresh')

    // Settling the removed entry schedules another GC timer for the same key.
    late.resolve('late')
    await lateCall.catch(() => {})
    await flushPromises()
    vi.advanceTimersByTime(1000)

    expect(queryCache.get(['late-settle'])).toBe(newEntry)
    wrapper2.unmount()
  })
})
