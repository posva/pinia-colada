import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp, ref } from 'vue'
import { mockWarn } from '@posva/test-utils'
import { defineInfiniteQueryOptions } from './define-infinite-query-options'
import { useInfiniteQuery } from './infinite-query'
import type { UseInfiniteQueryReturn } from './infinite-query'
import type { ErrorDefault } from './types-extension'
import { PiniaColada } from './pinia-colada'
import { useQueryCache } from './query-store'

describe('defineInfiniteQueryOptions', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  mockWarn()

  function setup() {
    const query = vi.fn(async ({ pageParam }: { pageParam: number }) => [pageParam])
    const itemsQuery = defineInfiniteQueryOptions((id: string) => ({
      key: ['items', id],
      query,
      initialPageParam: 0,
      getNextPageParam: (_lastPage: number[], _pages: number[][], lastPageParam: number) =>
        lastPageParam < 2 ? lastPageParam + 1 : null,
    }))

    const pinia = createPinia()
    const app = createApp({}).use(pinia).use(PiniaColada)
    const queryCache = app.runWithContext(() => useQueryCache())

    function mountItems(id = ref('a')) {
      let result!: UseInfiniteQueryReturn<number[], ErrorDefault, number>
      mount(
        {
          setup() {
            result = useInfiniteQuery(() => itemsQuery(id.value))
            return {}
          },
          template: `<div></div>`,
        },
        { global: { plugins: [pinia, PiniaColada] } },
      )
      return result
    }

    return { query, itemsQuery, queryCache, mountItems }
  }

  describe('with the query cache', () => {
    it('loads the first page with ensure and refresh', async () => {
      const { itemsQuery, queryCache } = setup()

      const state = await queryCache.refresh(queryCache.ensure(itemsQuery('a')))

      expect(state.data).toEqual({ pages: [[0]], pageParams: [0] })
      expect(queryCache.getQueryData(itemsQuery('a').key)).toEqual({
        pages: [[0]],
        pageParams: [0],
      })
    })

    it('refetches every loaded page with fetch', async () => {
      const { itemsQuery, queryCache, query, mountItems } = setup()
      const result = mountItems()
      await flushPromises()
      await result.loadNextPage()
      query.mockClear()

      await queryCache.fetch(queryCache.ensure(itemsQuery('a')))

      expect(query).toHaveBeenCalledTimes(2)
      expect(queryCache.getQueryData(itemsQuery('a').key)).toEqual({
        pages: [[0], [1]],
        pageParams: [0, 1],
      })
    })
  })

  describe('with useInfiniteQuery', () => {
    it('reuses the data loaded with the cache', async () => {
      const { itemsQuery, queryCache, query, mountItems } = setup()
      await queryCache.refresh(queryCache.ensure(itemsQuery('a')))
      query.mockClear()

      const result = mountItems()
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(0)
      expect(result.data.value).toEqual({ pages: [[0]], pageParams: [0] })
      expect(result.hasNextPage.value).toBe(true)
    })

    it('loads the next pages', async () => {
      const { itemsQuery, queryCache, mountItems } = setup()
      await queryCache.refresh(queryCache.ensure(itemsQuery('a')))

      const result = mountItems()
      await flushPromises()
      await result.loadNextPage()
      await result.loadNextPage()

      expect(result.data.value).toEqual({ pages: [[0], [1], [2]], pageParams: [0, 1, 2] })
      expect(result.hasNextPage.value).toBe(false)
    })

    it('uses an entry loaded with the cache after a key change', async () => {
      const { itemsQuery, queryCache, query, mountItems } = setup()
      const id = ref('a')
      const result = mountItems(id)
      await flushPromises()

      // a loader runs before the route param changes
      await queryCache.refresh(queryCache.ensure(itemsQuery('b')))
      query.mockClear()
      id.value = 'b'
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(0)
      expect(result.hasNextPage.value).toBe(true)
      await result.loadNextPage()
      expect(result.data.value).toEqual({ pages: [[0], [1]], pageParams: [0, 1] })
    })

    it('can be combined with other options', async () => {
      const { itemsQuery, query } = setup()
      const enabled = ref(false)
      let result!: UseInfiniteQueryReturn<number[], ErrorDefault, number>
      mount(
        {
          setup() {
            result = useInfiniteQuery(() => ({
              ...itemsQuery('a'),
              enabled: enabled.value,
              meta: { other: true },
            }))
            return {}
          },
          template: `<div></div>`,
        },
        { global: { plugins: [createPinia(), PiniaColada] } },
      )
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(0)

      enabled.value = true
      await flushPromises()
      await result.loadNextPage()

      expect(result.data.value).toEqual({ pages: [[0], [1]], pageParams: [0, 1] })
      expect(result.hasNextPage.value).toBe(true)
    })
  })
})
