import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createPinia } from 'pinia'
import { useInfiniteQuery, useQuery, PiniaColada, useQueryCache } from '@pinia/colada'
import type { UseQueryOptions } from '@pinia/colada'
import { PiniaColadaRetry } from './retry'

describe('Pinia Colada Retry Plugin', () => {
  beforeEach(() => {
    vi.clearAllTimers()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  enableAutoUnmount(afterEach)

  const RETRY_OPTIONS_DEFAULTS = {
    retry: 1,
    delay: 500,
  } as const

  function factory(queryOptions: UseQueryOptions) {
    const pinia = createPinia()
    const wrapper = mount(
      defineComponent({
        template: '<div></div>',
        setup() {
          return useQuery(queryOptions)
        },
      }),
      {
        global: {
          plugins: [
            pinia,
            [
              // split lines
              PiniaColada,
              { plugins: [PiniaColadaRetry(RETRY_OPTIONS_DEFAULTS)] },
            ],
          ],
        },
      },
    )

    return { wrapper, pinia }
  }

  it('apply global retry options', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    factory({
      key: ['key'],
      query,
    })

    // initial fetch fails
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    // first retry
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
    // no second retry because the default retry is 1
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('retry option with a number', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    factory({
      key: ['key'],
      query,
      retry: 2,
    })
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    // first retry
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
    // second retry
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(3)
    // no further retries
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(3)
  })

  it('retry option with a function', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    factory({
      key: ['key'],
      query,
      retry: (attempt, error) => {
        // stop retry when the error message is "ko"
        if ((error as Error).message === 'ko') return false
        return attempt < 2
      },
    })
    await flushPromises()
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('delay option with a number', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    factory({
      key: ['key'],
      query,
      retry: { delay: 500 },
    })

    // retry occurs exactly after 500ms
    await flushPromises()
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay - 100)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(100)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('delay option with a function', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })
    // 500ms for first retry, 1500ms for subsequent retries

    factory({
      key: ['key'],
      query,
      retry: {
        retry: 2,
        delay: (attempt) => {
          return attempt === 0 ? 500 : 1500
        },
      },
    })
    //  initial fetch fails
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    // first retry after 500ms
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
    // second retry after 1500ms
    vi.advanceTimersByTime(1500)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(3)
    // no further retries
    vi.advanceTimersByTime(1500)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(3)
  })

  it('no retries when retry option is 0', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })
    factory({
      key: ['key'],
      retry: 0,
      query,
    })

    await flushPromises()
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('no retries when query succeeds', async () => {
    const query = vi.fn(async () => 'ok')
    factory({
      key: ['key'],
      retry: 3,
      query,
    })

    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('invalidates data added before a query is used', async () => {
    const pinia = createPinia()
    mount(defineComponent({ template: '<div />' }), {
      global: {
        plugins: [pinia, [PiniaColada, { plugins: [PiniaColadaRetry()] }]],
      },
    })
    const queryCache = useQueryCache(pinia)

    queryCache.setQueryData(['todos', 1], { id: 1 })
    await queryCache.invalidateQueries({ key: ['todos', 1] }, false)

    expect(queryCache.getQueryData(['todos', 1])).toEqual({ id: 1 })
  })

  it('stop retries after the query becomes inactive', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    const { wrapper } = factory({
      key: ['key'],
      query,
    })

    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('reset retry count after the query becomes inactive', async () => {
    const queryOptions = {
      key: ['key'],
      query: vi.fn(async () => {
        throw new Error('ko')
      }),
      retry: 1,
    } satisfies UseQueryOptions

    const { wrapper } = factory(queryOptions)
    // initial fetch and first retry
    await flushPromises()
    expect(queryOptions.query).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(queryOptions.query).toHaveBeenCalledTimes(2)
    // deactivate query
    wrapper.unmount()
    // reactivate query and new initial fetch
    factory(queryOptions)
    await flushPromises()
    expect(queryOptions.query).toHaveBeenCalledTimes(3)
    // ensure retry count starts fresh
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(queryOptions.query).toHaveBeenCalledTimes(4)
  })

  it('reset retry count on manual fetch', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    const { wrapper } = factory({
      key: ['key'],
      query,
      retry: 1,
    })
    // initial fetch fails
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    // first retry
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
    // manual fetch resets retry count
    wrapper.vm.refetch()
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(3)
    // new retry
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(4)
    // no further retries
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(4)
  })

  describe('retry state tracking', () => {
    it('isRetrying is true while a retry is pending', async () => {
      const query = vi.fn(async () => {
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // initial fetch fails, first retry scheduled
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(1)
      expect((wrapper.vm as any).isRetrying).toBe(true)

      // first retry fires and fails, second retry scheduled
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(2)
      expect((wrapper.vm as any).isRetrying).toBe(true)

      // second retry fires and fails, retries exhausted
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(3)
      expect((wrapper.vm as any).isRetrying).toBe(false)
    })

    it('retryCount increments on each retry', async () => {
      const query = vi.fn(async () => {
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 3,
      })

      // initial fetch fails, first retry scheduled
      await flushPromises()
      expect((wrapper.vm as any).retryCount).toBe(1)

      // retry 1 fails
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect((wrapper.vm as any).retryCount).toBe(2)

      // retry 2 fails
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect((wrapper.vm as any).retryCount).toBe(3)

      // retries exhausted, count stays at 3
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(4)
      expect((wrapper.vm as any).retryCount).toBe(3)
    })

    it('resets retry state on success', async () => {
      let callCount = 0
      const query = vi.fn(async () => {
        if (++callCount === 1) throw new Error('ko')
        return 'ok'
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // first call fails, retry scheduled
      await flushPromises()
      expect((wrapper.vm as any).isRetrying).toBe(true)
      expect((wrapper.vm as any).retryCount).toBe(1)

      // retry succeeds
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect((wrapper.vm as any).isRetrying).toBe(false)
      expect((wrapper.vm as any).retryCount).toBe(0)
    })

    it('resets retry state on manual refetch', async () => {
      const query = vi.fn(async () => {
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // first failure, retry scheduled
      await flushPromises()
      expect((wrapper.vm as any).retryCount).toBe(1)

      // first retry fires and fails
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect((wrapper.vm as any).retryCount).toBe(2)

      // manual refetch resets and starts fresh retry cycle
      wrapper.vm.refetch()
      await flushPromises()
      expect((wrapper.vm as any).retryCount).toBe(1)
      expect((wrapper.vm as any).isRetrying).toBe(true)
    })

    it('isRetrying stays false when retry is 0', async () => {
      const query = vi.fn(async () => {
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 0,
      })

      await flushPromises()
      expect((wrapper.vm as any).isRetrying).toBe(false)
      expect((wrapper.vm as any).retryCount).toBe(0)
    })
  })

  describe('retry error suppression', () => {
    it('suppresses error state during retries', async () => {
      const query = vi.fn(async () => {
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // initial fetch fails, retry scheduled — error suppressed
      await flushPromises()
      expect((wrapper.vm as any).status).not.toBe('error')
      expect((wrapper.vm as any).error).toBeNull()
      expect((wrapper.vm as any).retryError).toEqual(new Error('ko'))
    })

    it('shows error when retries are exhausted', async () => {
      const query = vi.fn(async () => {
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 1,
      })

      // initial fetch fails, retry scheduled
      await flushPromises()
      expect((wrapper.vm as any).status).not.toBe('error')
      expect((wrapper.vm as any).retryError).toEqual(new Error('ko'))

      // retry fails, retries exhausted — error appears normally
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect((wrapper.vm as any).status).toBe('error')
      expect((wrapper.vm as any).error).toEqual(new Error('ko'))
      expect((wrapper.vm as any).retryError).toBeNull()
    })

    it('retryError is null on success', async () => {
      let callCount = 0
      const query = vi.fn(async () => {
        if (++callCount === 1) throw new Error('ko')
        return 'ok'
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // first call fails, retry scheduled
      await flushPromises()
      expect((wrapper.vm as any).retryError).toEqual(new Error('ko'))

      // retry succeeds
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect((wrapper.vm as any).error).toBeNull()
      expect((wrapper.vm as any).retryError).toBeNull()
    })

    it('reverts to success with previous data during retry', async () => {
      let callCount = 0
      const query = vi.fn(async () => {
        if (++callCount <= 1) return 'initial data'
        throw new Error('ko')
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // initial fetch succeeds
      await flushPromises()
      expect((wrapper.vm as any).status).toBe('success')
      expect((wrapper.vm as any).data).toBe('initial data')

      // refetch fails — state reverts to success with old data
      wrapper.vm.refetch()
      await flushPromises()
      expect((wrapper.vm as any).status).toBe('success')
      expect((wrapper.vm as any).data).toBe('initial data')
      expect((wrapper.vm as any).retryError).toEqual(new Error('ko'))
    })

    it('retryError is cleared on manual refetch', async () => {
      let callCount = 0
      const query = vi.fn(async () => {
        // first call fails, manual refetch succeeds
        if (++callCount === 1) throw new Error('ko')
        return 'ok'
      })

      const { wrapper } = factory({
        key: ['key'],
        query,
        retry: 2,
      })

      // first call fails, retry scheduled
      await flushPromises()
      expect((wrapper.vm as any).retryError).toEqual(new Error('ko'))

      // manual refetch succeeds
      wrapper.vm.refetch()
      await flushPromises()
      expect((wrapper.vm as any).retryError).toBeNull()
      expect((wrapper.vm as any).error).toBeNull()
      expect((wrapper.vm as any).status).toBe('success')
    })
  })

  describe('retryMap key uniqueness', () => {
    function twoQueryFactory(a: UseQueryOptions, b: UseQueryOptions) {
      const wrapper = mount(
        defineComponent({
          template: '<div></div>',
          setup() {
            const qa = useQuery(a)
            const qb = useQuery(b)
            return { qa, qb }
          },
        }),
        {
          global: {
            plugins: [
              createPinia(),
              [PiniaColada, { plugins: [PiniaColadaRetry(RETRY_OPTIONS_DEFAULTS)] }],
            ],
          },
        },
      )
      return { wrapper }
    }

    it('tracks retry state separately for keys with a shared join("/") representation', async () => {
      const queryA = vi.fn(async () => {
        throw new Error('A')
      })
      const queryB = vi.fn(async () => {
        throw new Error('B')
      })

      twoQueryFactory(
        { key: ['a/b'], query: queryA, retry: 2 },
        { key: ['a', 'b'], query: queryB, retry: 2 },
      )

      // both initial fetches fail
      await flushPromises()
      expect(queryA).toHaveBeenCalledTimes(1)
      expect(queryB).toHaveBeenCalledTimes(1)

      // first retry fires for each query (retryCount: 0 → 1)
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(queryA).toHaveBeenCalledTimes(2)
      expect(queryB).toHaveBeenCalledTimes(2)

      // second retry fires for each query (retryCount: 1 → 2)
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(queryA).toHaveBeenCalledTimes(3)
      expect(queryB).toHaveBeenCalledTimes(3)
    })

    it('tracks retry state separately for object-valued keys', async () => {
      const queryA = vi.fn(async () => {
        throw new Error('A')
      })
      const queryB = vi.fn(async () => {
        throw new Error('B')
      })

      twoQueryFactory(
        { key: ['users', { id: 1 }], query: queryA, retry: 2 },
        { key: ['users', { id: 2 }], query: queryB, retry: 2 },
      )

      await flushPromises()
      expect(queryA).toHaveBeenCalledTimes(1)
      expect(queryB).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(queryA).toHaveBeenCalledTimes(2)
      expect(queryB).toHaveBeenCalledTimes(2)

      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()
      expect(queryA).toHaveBeenCalledTimes(3)
      expect(queryB).toHaveBeenCalledTimes(3)
    })
  })

  it('no retries if enabled becomes false while waiting', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })
    const enabled = vi.fn(() => true)

    factory({
      key: ['key'],
      query,
      retry: 1,
      enabled,
    })
    // initial fetch fails
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)

    // disable while waiting
    enabled.mockReturnValue(false)

    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('cancel ongoing retries if query is cancelled', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    const { pinia, wrapper } = factory({
      key: ['key'],
      query,
      retry: 3,
    })
    const queryCache = useQueryCache(pinia)

    // initial fetch fails, retry scheduled
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.isRetrying).toBe(true)

    queryCache.cancelQueries({ key: ['key'] })
    expect(wrapper.vm.isRetrying).toBe(false)

    // retry window elapses - no new fetch should fire
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay * 5)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('resets retry state when query is cancelled', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    const { wrapper, pinia } = factory({
      key: ['key'],
      query,
      retry: 3,
    })
    const queryCache = useQueryCache(pinia)

    // initial fetch fails, retry scheduled - flags set
    await flushPromises()
    expect(wrapper.vm.isRetrying).toBe(true)
    expect(wrapper.vm.retryCount).toBe(1)
    expect(wrapper.vm.retryError).toEqual(new Error('ko'))

    queryCache.cancelQueries({ key: ['key'] })
    await flushPromises()

    expect(wrapper.vm.isRetrying).toBe(false)
    expect(wrapper.vm.retryCount).toBe(0)
    expect(wrapper.vm.retryError).toBeNull()
  })

  it('refetches after a scheduled retry is abandoned by unmount', async () => {
    const query = vi.fn(async () => {
      throw new Error('ko')
    })

    const { wrapper, pinia } = factory({ key: ['key'], query })

    // Initial fetch fails; retry plugin schedules a retry.
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)

    // Unmount before the retry fires — the scheduled callback will
    // bail on `!entry.active` without refetching.
    wrapper.unmount()
    vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(1)

    // Entry is pending with no data; must read as stale so a remount's
    // `refresh()` triggers a fetch.
    const queryCache = useQueryCache(pinia)
    const entry = queryCache.getEntries({ key: ['key'] })[0]!
    expect(entry.state.value.status).toBe('pending')
    expect(entry.state.value.data).toBeUndefined()
    expect(entry.stale).toBe(true)

    // Remount with the same key — should refetch.
    mount(
      defineComponent({
        template: '<div></div>',
        setup() {
          return useQuery({ key: ['key'], query })
        },
      }),
      {
        global: {
          plugins: [pinia, [PiniaColada, { plugins: [PiniaColadaRetry(RETRY_OPTIONS_DEFAULTS)] }]],
        },
      },
    )

    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
  })

  describe('infinite queries', () => {
    function mountInfinite() {
      const query = vi.fn(async ({ pageParam }: { pageParam: number }) => [pageParam])
      const wrapper = mount(
        defineComponent({
          template: '<div></div>',
          setup() {
            return useInfiniteQuery({
              key: ['key'],
              query,
              initialPageParam: 1,
              getNextPageParam: (_lastPage, _pages, lastPageParam) => lastPageParam + 1,
              getPreviousPageParam: (_firstPage, _pages, firstPageParam) =>
                firstPageParam > 0 ? firstPageParam - 1 : null,
            })
          },
        }),
        {
          global: {
            plugins: [
              createPinia(),
              [PiniaColada, { plugins: [PiniaColadaRetry(RETRY_OPTIONS_DEFAULTS)] }],
            ],
          },
        },
      )
      return { wrapper, query }
    }

    it.each([
      ['loadNextPage', { pages: [[1], [2]], pageParams: [1, 2] }],
      ['loadPreviousPage', { pages: [[0], [1]], pageParams: [0, 1] }],
    ] as const)('retries only the page of a failed %s()', async (method, data) => {
      const { wrapper, query } = mountInfinite()
      await flushPromises()

      query.mockRejectedValueOnce(new Error('ko'))
      await wrapper.vm[method]()

      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(3)
      expect(wrapper.vm.data).toEqual(data)
    })

    it('retries a failed refetch from the first page', async () => {
      const { wrapper, query } = mountInfinite()
      await flushPromises()
      await wrapper.vm.loadNextPage()

      query.mockClear()
      query.mockRejectedValueOnce(new Error('ko'))
      await wrapper.vm.refetch()

      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(3)
      expect(wrapper.vm.data).toEqual({ pages: [[1], [2]], pageParams: [1, 2] })
    })

    it('reloads every page on refetch() while a page retry is pending', async () => {
      const { wrapper, query } = mountInfinite()
      await flushPromises()

      query.mockRejectedValueOnce(new Error('ko'))
      await wrapper.vm.loadNextPage()

      query.mockClear()
      await wrapper.vm.refetch()
      vi.advanceTimersByTime(RETRY_OPTIONS_DEFAULTS.delay)
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(1)
      expect(wrapper.vm.data).toEqual({ pages: [[1]], pageParams: [1] })
    })
  })
})
