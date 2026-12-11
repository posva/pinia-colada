import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import type { App } from 'vue'
import { createApp, defineComponent, effectScope, inject, provide, ref } from 'vue'
import { defineQuery } from './define-query'
import { useInfiniteQuery } from './infinite-query'
import { useQuery } from './use-query'
import type { UseQueryOptions } from './query-options'
import { useQueryCache } from './query-store'
import { PiniaColada } from './pinia-colada'
import { delay, isSpy, mockWarn } from '@posva/test-utils'
import type { GlobalMountOptions } from '@posva/test-utils'

describe('defineQuery', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  enableAutoUnmount(afterEach)
  mockWarn()

  // https://github.com/posva/pinia-colada/discussions/312
  it('catches initial errors', async () => {
    const useTodoList = defineQuery({
      key: ['todos'],
      query: async () => {
        throw new Error('ko')
      },
    })

    const pinia = createPinia()
    mount(
      {
        setup() {
          useTodoList()
          return {}
        },
        render: () => null,
      },
      {
        global: {
          plugins: [pinia, PiniaColada],
        },
      },
    )

    const { refresh, error } = useTodoList()
    await refresh()

    expect(error.value).toBeInstanceOf(Error)
  })

  it('reuses the query in multiple places', async () => {
    const useTodoList = defineQuery({
      key: ['todos'],
      query: async () => [{ id: 1 }],
    })

    let returnedValues!: ReturnType<typeof useTodoList>
    mount(
      {
        setup() {
          returnedValues = useTodoList()
          return { ...returnedValues }
        },
        render: () => null,
      },
      {
        global: {
          plugins: [createPinia(), PiniaColada],
        },
      },
    )

    const { data } = useTodoList()
    expect(data).toBe(useTodoList().data)
    expect(data).toBe(returnedValues.data)
  })

  it('reuses the query in multiple places with a setup function', async () => {
    const useTodoList = defineQuery(() => {
      const todoFilter = ref<'all' | 'finished' | 'unfinished'>('all')
      const { data, ...rest } = useQuery({
        key: ['todos', { filter: todoFilter.value }],
        query: async () => [{ id: 1 }],
      })
      return { ...rest, todoList: data, todoFilter }
    })

    let returnedValues!: ReturnType<typeof useTodoList>
    mount(
      {
        setup() {
          returnedValues = useTodoList()
          return { ...returnedValues }
        },
        template: `<div></div>`,
      },
      {
        global: {
          plugins: [createPinia(), PiniaColada],
        },
      },
    )

    const { todoList, todoFilter } = useTodoList()
    expect(todoList).toBe(useTodoList().todoList)
    expect(todoList).toBe(returnedValues.todoList)
    expect(todoFilter).toBe(useTodoList().todoFilter)
    expect(todoFilter).toBe(returnedValues.todoFilter)
  })

  it('injects from app not from parent component', () => {
    const useData = defineQuery(() => {
      const value = inject('injected', 'ko')
      expect(value).toBe('ok')
      return { value }
    })
    const Injector = defineComponent({
      template: '<p>child</p>',
      setup() {
        return { ...useData() }
      },
    })
    mount(
      {
        template: '<Injector />',
        components: { Injector },
        setup() {
          provide('injected', 'ko-component')
          return {}
        },
      },
      {
        global: {
          plugins: [createPinia(), PiniaColada],
          provide: {
            injected: 'ok',
          },
        },
      },
    )

    expect(useData().value).toBe('ok')
  })

  // tests that are specific to the nested scope created for each defineQuery
  // that allows them to mimic useQuery behavior in components
  describe('nested scope', () => {
    it('avoids reading the key if not active (unmounted component)', async () => {
      const routeId = ref(1)
      const key = vi.fn(() => ['key', routeId.value])
      const useProfile = defineQuery(() => {
        return useQuery({
          key,
          query: async () => ({ name: 'Eduardo' }),
        })
      })

      const wrapper = mount(
        {
          setup() {
            return { ...useProfile() }
          },
          template: `<div></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()
      // we only care about after the unmount
      key.mockClear()
      wrapper.unmount()
      routeId.value = 2
      await flushPromises()
      expect(key).toHaveBeenCalledTimes(0)
    })

    it.each([false, true])('skips inactive keys on v-if (unscoped: %s)', async (unscoped) => {
      const routeId = ref(1)
      const key = vi.fn(() => ['key', routeId.value])
      const useProfile = defineQuery(() => {
        return useQuery({
          key,
          query: async () => ({ name: 'Eduardo' }),
        })
      })

      const ViewComponent = defineComponent({
        setup() {
          return { ...useProfile() }
        },
        template: `<div></div>`,
      })

      mount(
        {
          components: { ViewComponent },
          setup() {
            return { routeId }
          },
          template: `<div>{{ routeId }}<ViewComponent v-if="routeId === 1" /></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()
      if (unscoped) useProfile()
      key.mockClear()
      routeId.value = 2
      await flushPromises()
      expect(key).toHaveBeenCalledTimes(0)
    })

    it('reactivates if a new component mounts', async () => {
      const routeId = ref(1)
      const key = vi.fn(() => {
        return ['key', routeId.value]
      })
      const query = vi.fn(async () => ({ name: 'Eduardo', id: routeId.value }))
      const useProfile = defineQuery(() => {
        return useQuery({ key, query, staleTime: 1000 })
      })

      const ViewComponent = defineComponent({
        setup() {
          return { ...useProfile() }
        },
        template: `<div></div>`,
      })

      mount(
        {
          components: { ViewComponent },
          setup() {
            return { routeId }
          },
          template: `<div>{{ routeId }}<ViewComponent v-if="routeId === 1" /></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()
      query.mockClear()
      key.mockClear()
      routeId.value = 2
      await flushPromises()
      // they shouldn't be computed while the component is not used
      expect(query).toHaveBeenCalledTimes(0)
      expect(key).toHaveBeenCalledTimes(0)

      // query is still stale
      routeId.value = 1
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(0)

      // a tick
      routeId.value = 2
      await flushPromises()

      // ensure the query is stale so it refetches
      vi.advanceTimersByTime(1001)
      routeId.value = 1
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(1)
    })

    // https://github.com/posva/pinia-colada/issues/246
    it('reactivates if the key changes to a cached data used in a nested component', async () => {
      const useProfile = defineQuery(() => {
        const id = ref(1)
        const query = useQuery({
          key: () => ['key', id.value],
          query: async () => id.value,
        })

        return { id, ...query }
      })

      const NestedComponent = defineComponent({
        setup() {
          const { data } = useProfile()
          return { data }
        },
        template: '<div>{{data}}</div>',
      })

      const wrapper = mount(
        {
          setup() {
            return { ...useProfile() }
          },
          components: { NestedComponent },
          template: `<div>{{ data }}=<NestedComponent v-if="id === 1" /></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )
      const { id } = useProfile()

      await flushPromises()
      expect(wrapper.text()).toBe('1=1')
      id.value = 2
      await flushPromises()
      expect(wrapper.text()).toBe('2=')
      id.value = 1
      await flushPromises()
      expect(wrapper.text()).toBe('1=1')
      id.value = 2
      await flushPromises()
      expect(wrapper.text()).toBe('2=')
    })

    it('does not abort the signal if the query already succeeded when key changes', async () => {
      const abortListener = vi.fn()

      const useData = defineQuery(() => {
        const id = ref(1)
        const query = useQuery({
          key: () => ['key', id.value],
          async query({ signal }) {
            signal.addEventListener('abort', abortListener)
            return 'ok'
          },
        })
        return { id, ...query }
      })

      const wrapper = mount(
        {
          setup() {
            return { ...useData() }
          },
          template: `<div></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      // Wait for first query to complete
      await flushPromises()
      expect(wrapper.vm.data).toBe('ok')
      expect(wrapper.vm.status).toBe('success')

      // Change the key via the exposed id ref
      const { id } = useData()
      id.value = 2
      await flushPromises()

      // The abort listener from the first (already succeeded) query
      // should NOT have been called
      expect(abortListener).toHaveBeenCalledTimes(0)
    })
  })

  describe('key changes with multiple components', () => {
    function mountComponents(count: number, useIt: () => unknown, pinia = createPinia()) {
      const wrappers = Array.from({ length: count }, () =>
        mount(
          defineComponent({
            render: () => null,
            setup() {
              useIt()
              return {}
            },
          }),
          { global: { plugins: [pinia, PiniaColada] } },
        ),
      )
      return { wrappers, queryCache: useQueryCache(pinia), pinia }
    }

    it('keeps a plain query active when a defined query changes key', async () => {
      const id = ref('a')
      const useItem = defineQuery(() =>
        useQuery({ key: () => ['item', id.value], query: async () => id.value }),
      )

      const { queryCache } = mountComponents(1, () => {
        useItem()
        useQuery({ key: ['item', 'a'], query: async () => 'a' })
      })
      await flushPromises()

      expect(queryCache.get(['item', 'a'])?.active).toBe(true)

      id.value = 'b'
      await flushPromises()

      expect(queryCache.get(['item', 'a'])?.active).toBe(true)
    })

    it('keeps a plain query active in a separate component when a defined query changes key', async () => {
      const id = ref('a')
      const pinia = createPinia()
      const useItem = defineQuery(() =>
        useQuery({ key: () => ['item', id.value], query: async () => id.value }),
      )

      mountComponents(1, useItem, pinia)
      const { queryCache } = mountComponents(
        1,
        () => useQuery({ key: ['item', 'a'], query: async () => 'a' }),
        pinia,
      )
      await flushPromises()

      expect(queryCache.get(['item', 'a'])?.active).toBe(true)

      id.value = 'b'
      await flushPromises()

      expect(queryCache.get(['item', 'a'])?.active).toBe(true)
    })

    it('fetches when enabled after the first consumer unmounts', async () => {
      const enabled = ref(false)
      const query = vi.fn(async () => 'item')
      const useItem = defineQuery(() => useQuery({ key: ['item'], enabled, query }))
      const { wrappers, queryCache } = mountComponents(2, useItem)
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(0)

      wrappers[0]!.unmount()
      enabled.value = true
      await flushPromises()

      expect(queryCache.getQueryData(['item'])).toBe('item')
      expect(query).toHaveBeenCalledTimes(1)
    })

    it('keeps a shared static key active when another consumer mounts during a key change', async () => {
      const id = ref('a')
      const useItem = defineQuery(() => {
        const fixed = useQuery({ key: ['item', 'a'], query: async () => 'a' })
        const moving = useQuery({ key: () => ['item', id.value], query: async () => id.value })
        return { fixed, moving }
      })
      const { wrappers, queryCache, pinia } = mountComponents(2, useItem)
      await flushPromises()

      id.value = 'b'
      // Mount before the entry watcher runs.
      const later = mountComponents(1, useItem, pinia)
      await flushPromises()

      expect(queryCache.get(['item', 'a'])?.active).toBe(true)

      for (const wrapper of [...wrappers, ...later.wrappers]) wrapper.unmount()
      expect(queryCache.get(['item', 'b'])?.active).toBe(false)
    })

    it('cleans up the last tracked key when unmounted before the watcher runs', async () => {
      const id = ref('a')
      const useItem = defineQuery(() =>
        useQuery({ key: () => ['item', id.value], query: async () => id.value, gcTime: 1000 }),
      )
      const { wrappers, queryCache, pinia } = mountComponents(2, useItem)
      await flushPromises()

      id.value = 'b'
      await flushPromises()
      id.value = 'c'
      const later = mountComponents(1, useItem, pinia)
      for (const wrapper of wrappers) wrapper.unmount()
      await flushPromises()

      expect(queryCache.get(['item', 'b'])?.active).toBe(false)
      expect(queryCache.get(['item', 'c'])?.active).toBe(true)

      later.wrappers[0]!.unmount()
      vi.advanceTimersByTime(1000)
      expect(queryCache.getEntries({ key: ['item'] })).toHaveLength(0)
    })

    it('does not abort a shared pending query when another query changes its key', async () => {
      const id = ref('a')
      const pending = Promise.withResolvers<string>()
      const signals: AbortSignal[] = []
      const query = ({ signal }: { signal: AbortSignal }) => {
        signals.push(signal)
        return pending.promise
      }
      const useItem = defineQuery(() => {
        useQuery({ key: ['item', 'a'], query })
        useQuery({ key: () => ['item', id.value], query })
      })
      const { queryCache } = mountComponents(1, useItem)
      await flushPromises()
      const initialSignal = signals[0]!

      id.value = 'b'
      await flushPromises()
      expect(initialSignal.aborted).toBe(false)

      pending.resolve('ok')
      await flushPromises()
      expect(queryCache.getQueryData(['item', 'a'])).toBe('ok')
      expect(queryCache.getQueryData(['item', 'b'])).toBe('ok')
    })

    it('does not abort a pending query that moves to another useQuery()', async () => {
      const page = ref(1)
      const pending = Promise.withResolvers<string>()
      const query = vi.fn((_page: number, _signal: AbortSignal) => pending.promise)
      const useItem = defineQuery(() => {
        useQuery({
          key: () => ['page', page.value],
          query: ({ signal }) => query(page.value, signal),
        })
        // prefetch the next page
        useQuery({
          key: () => ['page', page.value + 1],
          query: ({ signal }) => query(page.value + 1, signal),
        })
      })
      mountComponents(1, useItem)
      await flushPromises()
      const page2Signal = query.mock.calls.find(([p]) => p === 2)![1]

      page.value = 2
      await flushPromises()

      expect(page2Signal.aborted).toBe(false)
      expect(query.mock.calls.filter(([p]) => p === 2)).toHaveLength(1)
    })

    it('does not refetch the previous key when it is invalidated', async () => {
      const id = ref('a')
      const query = vi.fn(async () => id.value)
      const useItem = defineQuery(() => useQuery({ key: () => ['item', id.value], query }))
      const { queryCache } = mountComponents(2, useItem)
      await flushPromises()

      id.value = 'b'
      await flushPromises()
      query.mockClear()

      await queryCache.invalidateQueries({ key: ['item', 'a'] })

      expect(query).toHaveBeenCalledTimes(0)
      expect(queryCache.getQueryData(['item', 'a'])).toBe('a')
      expect(queryCache.get(['item', 'a'])?.active).toBe(false)
      expect(queryCache.get(['item', 'b'])?.active).toBe(true)
    })

    it('does not refetch a disabled query when it is invalidated', async () => {
      const query = vi.fn(async () => 'ok')
      const useItem = defineQuery(() => useQuery({ key: ['item'], query, enabled: false }))
      const { queryCache } = mountComponents(1, useItem)
      await flushPromises()

      await queryCache.invalidateQueries({ key: ['item'] })

      expect(query).toHaveBeenCalledTimes(0)
    })

    it('keeps the new entry active while a later component still uses it', async () => {
      const id = ref('a')
      const useItem = defineQuery(() =>
        useQuery({ key: () => ['item', id.value], query: async () => id.value }),
      )
      const { wrappers, queryCache } = mountComponents(2, useItem)
      await flushPromises()

      id.value = 'b'
      await flushPromises()
      wrappers[0]!.unmount()

      expect(queryCache.get(['item', 'b'])?.active).toBe(true)
    })

    it('garbage collects the new entry when the first component unmounted before the key change', async () => {
      const id = ref('a')
      const useItem = defineQuery(() =>
        useQuery({ key: () => ['item', id.value], query: async () => id.value, gcTime: 1000 }),
      )
      const { wrappers, queryCache } = mountComponents(2, useItem)
      await flushPromises()

      wrappers[0]!.unmount()
      id.value = 'b'
      await flushPromises()
      expect(queryCache.get(['item', 'b'])?.active).toBe(true)

      wrappers[1]!.unmount()
      expect(queryCache.get(['item', 'b'])?.active).toBe(false)
      vi.advanceTimersByTime(1000)
      expect(queryCache.getQueryData(['item', 'b'])).toBeUndefined()
    })
  })

  describe('refetchOnMount', () => {
    it('refreshes the query if mounted in a new component', async () => {
      const spy = vi.fn(async () => {
        return 'todos'
      })
      const useTodoList = defineQuery({
        key: ['todos'],
        query: spy,
        refetchOnMount: true,
        staleTime: 100,
      })
      let returnedValues!: ReturnType<typeof useTodoList>

      const pinia = createPinia()
      const Component = defineComponent({
        setup() {
          returnedValues = useTodoList()
          return {}
        },
        template: `<div></div>`,
      })

      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      await flushPromises()

      const { data, status, asyncStatus } = returnedValues
      expect(spy).toHaveBeenCalledTimes(1)
      expect(status.value).toBe('success')
      expect(data.value).toEqual('todos')

      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      // still called only once
      expect(spy).toHaveBeenCalledTimes(1)
      // no ongoing call
      expect(status.value).toBe('success')
      expect(data.value).toEqual('todos')
      await flushPromises()
      expect(status.value).toBe('success')

      vi.advanceTimersByTime(101)
      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      // it should be loading
      expect(asyncStatus.value).toBe('loading')
      expect(data.value).toEqual('todos')
      await flushPromises()

      expect(spy).toHaveBeenCalledTimes(2)
    })

    // https://github.com/posva/pinia-colada/issues/290
    it('keeps reactivity after unmounting', async () => {
      const routeId = ref(1)
      const key = vi.fn(() => ['key', routeId.value])
      const query = vi.fn(async () => routeId.value)
      const useProfile = defineQuery(() => {
        return useQuery({ key, query, staleTime: 1000 })
      })

      const ViewComponent = defineComponent({
        setup() {
          return { ...useProfile() }
        },
        template: `<div>{{ data }}</div>`,
      })

      const wrapper = mount(
        {
          components: { ViewComponent },
          setup() {
            return { routeId }
          },
          template: `<div>{{ routeId }}:<ViewComponent v-if="routeId !== 0" /></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()
      routeId.value = 2
      await flushPromises()

      // hide the View, should pause the effect
      routeId.value = 0
      await flushPromises()

      routeId.value = 1
      await flushPromises()
      // ensures that we have both values up to date
      expect(wrapper.text()).toBe('1:1')
    })

    it('refetches if refetchOnMount is always', async () => {
      const query = vi.fn(async () => {
        return 'todos'
      })
      const useTodoList = defineQuery({
        key: ['todos'],
        query,
        refetchOnMount: 'always',
        staleTime: 100,
      })
      let returnedValues!: ReturnType<typeof useTodoList>

      const pinia = createPinia()
      const Component = defineComponent({
        setup() {
          returnedValues = useTodoList()
          return {}
        },
        template: `<div></div>`,
      })

      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      await flushPromises()

      const { data, status } = returnedValues
      expect(query).toHaveBeenCalledTimes(1)
      expect(status.value).toBe('success')
      expect(data.value).toEqual('todos')

      query.mockClear()
      await flushPromises()
      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      expect(query).toHaveBeenCalledTimes(1)
    })

    it('does not refetch if refetchOnMount is false', async () => {
      const spy = vi.fn(async () => {
        return 'todos'
      })
      const useTodoList = defineQuery({
        key: ['todos'],
        query: spy,
        refetchOnMount: false,
        staleTime: 100,
      })
      let returnedValues!: ReturnType<typeof useTodoList>

      const pinia = createPinia()
      const Component = defineComponent({
        setup() {
          returnedValues = useTodoList()
          return {}
        },
        template: `<div></div>`,
      })

      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      await flushPromises()

      const { data, status } = returnedValues
      expect(spy).toHaveBeenCalledTimes(1)
      expect(status.value).toBe('success')
      expect(data.value).toEqual('todos')

      mount(Component, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      expect(spy).toHaveBeenCalledTimes(1)
    })

    it('does not trigger if mounted multiple times while enabled is false', async () => {
      const spy = vi.fn(async () => 'ko')
      const useDefinedQuery = defineQuery({
        enabled: false,
        key: ['id'],
        query: spy,
      })

      const pinia = createPinia()

      const Comp1 = defineComponent({
        setup() {
          useDefinedQuery()
          return {}
        },
        template: `<div></div>`,
      })
      const Comp2 = defineComponent({
        setup() {
          useDefinedQuery()
          return {}
        },
        template: `<div></div>`,
      })

      mount(Comp1, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      mount(Comp2, {
        global: {
          plugins: [pinia, PiniaColada],
        },
      })
      await flushPromises()

      expect(spy).toHaveBeenCalledTimes(0)
    })
  })

  // https://github.com/posva/pinia-colada/discussions/485
  describe('refetchOnWindowFocus', () => {
    it('does not refetch inactive queries from unmounted components', async () => {
      const pinia = createPinia()
      const postsQuery = vi.fn(async () => 'posts-data')
      const usersQuery = vi.fn(async () => 'users-data')

      const usePosts = defineQuery(() => {
        const { state, asyncStatus, ...rest } = useQuery({
          key: ['posts'],
          query: postsQuery,
          staleTime: 1000,
        })
        return { ...rest, state, asyncStatus }
      })

      const useUsers = defineQuery(() => {
        const { state, asyncStatus, ...rest } = useQuery({
          key: ['users'],
          query: usersQuery,
          staleTime: 1000,
        })
        return { ...rest, state, asyncStatus }
      })

      // Mount component A with a "posts" query (simulates navigating to the Posts page)
      const wrapperA = mount(
        defineComponent({
          render: () => null,
          setup() {
            return { ...usePosts() }
          },
        }),
        {
          global: {
            plugins: [pinia, PiniaColada],
          },
        },
      )

      await flushPromises()
      expect(postsQuery).toHaveBeenCalledTimes(1)

      // Unmount component A (simulates navigating away from the Posts page)
      wrapperA.unmount()

      // Mount component B with a "users" query (simulates navigating to the Users page)
      const wrapperB = mount(
        defineComponent({
          render: () => null,
          setup() {
            return { ...useUsers() }
          },
        }),
        {
          global: {
            plugins: [pinia, PiniaColada],
          },
        },
      )

      await flushPromises()
      expect(usersQuery).toHaveBeenCalledTimes(1)

      // Advance time past staleTime so both entries become stale
      vi.advanceTimersByTime(1001)

      // Simulate tab refocus
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()

      // The active "users" query should be refetched
      expect(usersQuery).toHaveBeenCalledTimes(2)
      // The inactive "posts" query should NOT be refetched
      expect(postsQuery).toHaveBeenCalledTimes(1)

      wrapperB.unmount()
    })
    it('refetches when a disabled useQuery() shares the key', async () => {
      const pinia = createPinia()
      const query = vi.fn(async () => 'todos')
      const useTodos = defineQuery(() =>
        useQuery({ key: ['todos'], query, refetchOnWindowFocus: 'always' }),
      )
      const global = { plugins: [pinia, PiniaColada] }
      mount({ render: () => null, setup: () => ({ ...useTodos() }) }, { global })
      mount(
        {
          render: () => null,
          setup: () => ({ ...useQuery({ key: ['todos'], query, enabled: false }) }),
        },
        { global },
      )
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(1)

      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(2)
    })
  })

  // https://github.com/posva/pinia-colada/discussions/485
  describe('refetchOnReconnect', () => {
    it('does not refetch inactive queries from unmounted components', async () => {
      const pinia = createPinia()
      const postsQuery = vi.fn(async () => 'posts-data')
      const usersQuery = vi.fn(async () => 'users-data')

      const usePosts = defineQuery(() => {
        const { state, asyncStatus, ...rest } = useQuery({
          key: ['posts'],
          query: postsQuery,
          staleTime: 1000,
        })
        return { ...rest, state, asyncStatus }
      })

      const useUsers = defineQuery(() => {
        const { state, asyncStatus, ...rest } = useQuery({
          key: ['users'],
          query: usersQuery,
          staleTime: 1000,
        })
        return { ...rest, state, asyncStatus }
      })

      // Mount component A with a "posts" query (simulates navigating to the Posts page)
      const wrapperA = mount(
        defineComponent({
          render: () => null,
          setup() {
            return { ...usePosts() }
          },
        }),
        {
          global: {
            plugins: [pinia, PiniaColada],
          },
        },
      )

      await flushPromises()
      expect(postsQuery).toHaveBeenCalledTimes(1)

      // Unmount component A (simulates navigating away from the Posts page)
      wrapperA.unmount()

      // Mount component B with a "users" query (simulates navigating to the Users page)
      const wrapperB = mount(
        defineComponent({
          render: () => null,
          setup() {
            return { ...useUsers() }
          },
        }),
        {
          global: {
            plugins: [pinia, PiniaColada],
          },
        },
      )

      await flushPromises()
      expect(usersQuery).toHaveBeenCalledTimes(1)

      // Advance time past staleTime so both entries become stale
      vi.advanceTimersByTime(1001)

      // Simulate reconnect
      window.dispatchEvent(new Event('online'))
      await flushPromises()

      // The active "users" query should be refetched
      expect(usersQuery).toHaveBeenCalledTimes(2)
      // The inactive "posts" query should NOT be refetched
      expect(postsQuery).toHaveBeenCalledTimes(1)

      wrapperB.unmount()
    })
    it('refetches when a disabled useQuery() shares the key', async () => {
      const pinia = createPinia()
      const query = vi.fn(async () => 'todos')
      const useTodos = defineQuery(() => useQuery({ key: ['todos'], query, staleTime: 0 }))
      const global = { plugins: [pinia, PiniaColada] }
      mount({ render: () => null, setup: () => ({ ...useTodos() }) }, { global })
      mount(
        {
          render: () => null,
          setup: () => ({ ...useQuery({ key: ['todos'], query, staleTime: 0, enabled: false }) }),
        },
        { global },
      )
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(1)

      window.dispatchEvent(new Event('online'))
      await flushPromises()

      expect(query).toHaveBeenCalledTimes(2)
    })
  })

  describe('abort signal', () => {
    it('aborts the signal if the query is not active anymore (key changes)', async () => {
      const key = ref(1)
      const useProfile = defineQuery(() => {
        return useQuery({
          key: () => ['key', key.value],
          async query({ signal }) {
            await delay(100)
            if (signal.aborted) {
              return 'ok'
            }
            return 'ko'
          },
        })
      })

      const wrapper = mount(
        {
          setup() {
            return { ...useProfile() }
          },
          template: `<div></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()
      expect(wrapper.vm.data).toBe(undefined)
      key.value = 2
      // we advance before letting the new query trigger
      vi.advanceTimersByTime(100)
      await flushPromises()
      const queryCache = useQueryCache()
      expect(queryCache.getQueryData(['key', 1])).toBe('ok')
      expect(queryCache.getQueryData(['key', 2])).toBe(undefined)
    })

    it('aborts the signal if the query is not active anymore (unmount)', async () => {
      const useProfile = defineQuery(() => {
        return useQuery({
          key: () => ['key'],
          async query({ signal }) {
            await delay(100)
            if (signal.aborted) {
              return 'ok'
            }
            return 'ko'
          },
        })
      })

      const wrapper = mount(
        {
          setup() {
            return { ...useProfile() }
          },
          template: `<div></div>`,
        },
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()
      expect(wrapper.vm.data).toBe(undefined)
      wrapper.unmount()
      // we advance before letting the new query trigger
      vi.advanceTimersByTime(100)
      await flushPromises()
      const queryCache = useQueryCache()
      expect(queryCache.getQueryData(['key'])).toBe('ok')
    })
  })

  // https://github.com/posva/pinia-colada/issues/689
  describe('nested defineQuery()', () => {
    function mountWith(setup: () => unknown) {
      return mount(
        { setup: () => (setup(), {}), render: () => null },
        { global: { plugins: [createPinia(), PiniaColada] } },
      )
    }

    it('warns when called inside the setup of another defineQuery()', () => {
      const useInner = defineQuery({ key: ['inner'], query: async () => 'inner' })
      const useOuter = defineQuery(() => {
        useInner()
        return useQuery({ key: ['outer'], query: async () => 'outer' })
      })

      mountWith(() => useOuter())

      expect('inside the setup of another').toHaveBeenWarnedTimes(1)
    })

    it('warns when the inner defineQuery() was already used', () => {
      const useInner = defineQuery({ key: ['inner'], query: async () => 'inner' })
      const useOuter = defineQuery(() => {
        useInner()
        return useQuery({ key: ['outer'], query: async () => 'outer' })
      })

      mountWith(() => {
        useInner()
        useOuter()
      })

      expect('inside the setup of another').toHaveBeenWarnedTimes(1)
    })
  })

  describe('outside of components', () => {
    let app: App
    beforeEach(() => {
      const pinia = createPinia()
      app = createApp({ render: () => null })
        .use(pinia)
        .use(PiniaColada, {})
      app.mount(document.createElement('div'))
    })
    afterEach(() => {
      app?.unmount()
    })

    it('reuses the query', async () => {
      const useTodoList = defineQuery({
        key: ['todos'],
        query: async () => [{ id: 1 }],
      })

      // to have access to inject
      app.runWithContext(() => {
        const { data } = useTodoList()
        expect(data).toBe(useTodoList().data)
      })
    })

    it('reuses the query with a setup function', async () => {
      const useTodoList = defineQuery(() => {
        const todoFilter = ref<'all' | 'finished' | 'unfinished'>('all')
        const { data, ...rest } = useQuery({
          key: ['todos', { filter: todoFilter.value }],
          query: async () => [{ id: 1 }],
        })
        return { ...rest, todoList: data, todoFilter }
      })

      app.runWithContext(() => {
        const { todoList, todoFilter } = useTodoList()
        expect(todoList).toBe(useTodoList().todoList)
        expect(todoFilter).toBe(useTodoList().todoFilter)
      })
    })

    it('refreshes the query when called', async () => {
      const spy = vi.fn(async () => {
        return 'todos'
      })
      const useTodoList = defineQuery({
        key: ['todos'],
        query: spy,
        staleTime: 100,
        refetchOnMount: true,
      })

      await app.runWithContext(async () => {
        const { data, status } = useTodoList()
        await flushPromises()
        expect(spy).toHaveBeenCalledTimes(1)

        expect(status.value).toBe('success')
        expect(data.value).toEqual('todos')

        // should not trigger a refresh
        useTodoList()
        await flushPromises()
        expect(spy).toHaveBeenCalledTimes(1)

        vi.advanceTimersByTime(101)

        useTodoList()
        await flushPromises()
        expect(spy).toHaveBeenCalledTimes(2)
      })
    })
  })

  describe('gcTime', () => {
    describe('with component', () => {
      function mountSimple<TData = string>(
        options: Partial<UseQueryOptions<TData>> = {},
        mountOptions?: GlobalMountOptions,
      ) {
        const queryFunction = options.query
          ? isSpy(options.query)
            ? options.query
            : vi.fn(options.query)
          : vi.fn(async () => 'todos')
        const useTodoList = defineQuery(() => {
          const query = useQuery({
            key: ['todos'],
            gcTime: 1000,
            ...options,
            // @ts-expect-error: generic unmatched but types work
            query: queryFunction,
          })
          return { ...query }
        })
        let returnedValues: ReturnType<typeof useTodoList>

        const wrapper = mount(
          defineComponent({
            render: () => null,
            setup() {
              returnedValues = useTodoList()
              return { ...returnedValues }
            },
          }),
          {
            global: {
              plugins: [...(mountOptions?.plugins || [createPinia()]), PiniaColada],
            },
          },
        )
        return wrapper
      }

      it('deletes the cache once the component is unmounted after the delay', async () => {
        const wrapper = mountSimple()
        await flushPromises()

        const cache = useQueryCache()
        expect(cache.getQueryData(['todos'])).toBe('todos')

        wrapper.unmount()
        vi.advanceTimersByTime(999)
        // still there
        expect(cache.getQueryData(['todos'])).toBe('todos')
        vi.advanceTimersByTime(1)
        expect(cache.getQueryData(['todos'])).toBeUndefined()
      })

      it('keeps the cache if the query is reused by a new component before the delay', async () => {
        const pinia = createPinia()
        const query = vi.fn(async () => 'todos')
        const options = {
          key: ['todos'],
          query,
          gcTime: 1000,
        } satisfies UseQueryOptions<string>
        const w1 = mountSimple(options, { plugins: [pinia] })
        await flushPromises()

        const cache = useQueryCache()
        expect(cache.getQueryData(['todos'])).toBe('todos')

        w1.unmount()
        vi.advanceTimersByTime(999)
        // still there
        expect(cache.getQueryData(['todos'])).toBe('todos')

        // create new component
        const w2 = mountSimple(options, { plugins: [pinia] })

        vi.advanceTimersByTime(1)
        // still there
        expect(cache.getQueryData(['todos'])).toBe('todos')
        // check that gcTime doesn't impact it
        vi.advanceTimersByTime(1000)
        expect(cache.getQueryData(['todos'])).toBe('todos')
        w2.unmount()
        vi.advanceTimersByTime(999)
        expect(cache.getQueryData(['todos'])).toBe('todos')
        vi.advanceTimersByTime(1)
        expect(cache.getQueryData(['todos'])).toBeUndefined()
      })

      it('deletes the cache of an old key while the component is mounted', async () => {
        const key = ref(1)
        mountSimple({ key: () => [key.value] })
        const cache = useQueryCache()

        await flushPromises()
        expect(cache.getQueryData([1])).toBe('todos')

        // trigger a new entry
        key.value = 2

        // let the query finish
        await flushPromises()

        expect(cache.getQueryData([2])).toBe('todos')
        // still not deleted
        expect(cache.getQueryData([1])).toBe('todos')

        // trigger cleanup
        vi.advanceTimersByTime(1000)
        expect(cache.getQueryData([1])).toBeUndefined()
      })

      it('keeps the cache if the query key changes before the delay', async () => {
        const key = ref(1)
        mountSimple({ key: () => [key.value] })
        const cache = useQueryCache()

        await flushPromises()
        expect(cache.getQueryData([1])).toBe('todos')

        // trigger a new entry
        key.value = 2

        // let the query finish
        await flushPromises()

        // check the values are still there
        expect(cache.getQueryData([1])).toBe('todos')
        expect(cache.getQueryData([2])).toBe('todos')

        vi.advanceTimersByTime(999)
        expect(cache.getQueryData([1])).toBe('todos')

        // go back to 1
        key.value = 1
        await flushPromises()

        // should not have deleted it
        expect(cache.getQueryData([1])).toBe('todos')
        expect(cache.getQueryData([2])).toBe('todos')
      })

      it('garbage collects all queries in dynamic queries', async () => {
        const routeId = ref(1)
        const key = vi.fn(() => ['key', routeId.value])
        const query = vi.fn(async () => routeId.value)
        const useProfile = defineQuery(() => {
          return useQuery({ key, query, gcTime: 1000 })
        })

        const ViewComponent = defineComponent({
          setup() {
            return { ...useProfile() }
          },
          template: `<div>{{ data }}</div>`,
        })

        const pinia = createPinia()
        const wrapper = mount(
          {
            components: { ViewComponent },
            setup() {
              return { routeId }
            },
            template: `<div>{{ routeId }}:<ViewComponent v-if="routeId !== 0" /></div>`,
          },
          {
            global: {
              plugins: [pinia, PiniaColada],
            },
          },
        )

        // we need to go to one page, then change to the other
        // so we have two entries in the cache
        await flushPromises()
        routeId.value = 2
        await flushPromises()

        // hide the View, should pause the effect
        // and make all queries inactive
        routeId.value = 0
        await flushPromises()

        const queryCache = useQueryCache(pinia)
        vi.advanceTimersByTime(999)
        expect(queryCache.getEntries({ key: ['key'] })).toHaveLength(2)
        vi.advanceTimersByTime(1)
        expect(queryCache.getEntries({ key: ['key'] })).toHaveLength(0)
        wrapper.unmount()
      })

      // https://github.com/posva/pinia-colada/issues/646
      it('reads the cache entry when remounted after it was garbage collected', async () => {
        const pinia = createPinia()
        const useTodos = defineQuery(() =>
          useQuery({ key: ['todos'], query: async () => 'todos', gcTime: 1000 }),
        )
        function mountDefinedQuery() {
          let returned!: ReturnType<typeof useTodos>
          const wrapper = mount(
            defineComponent({
              render: () => null,
              setup() {
                returned = useTodos()
                return {}
              },
            }),
            { global: { plugins: [pinia, PiniaColada] } },
          )
          return { wrapper, returned }
        }

        const first = mountDefinedQuery()
        await flushPromises()
        const cache = useQueryCache(pinia)

        first.wrapper.unmount()
        expect(cache.get(['todos'])).toBeDefined()
        vi.advanceTimersByTime(1000)
        expect(cache.get(['todos'])).toBeFalsy()

        const { returned } = mountDefinedQuery()
        await flushPromises()
        expect(returned.data.value).toBe('todos')
        expect(cache.get(['todos'])).toBeDefined()

        cache.setQueryData(['todos'], 'patched')
        await flushPromises()
        expect(returned.data.value).toBe('patched')
      })

      it('does not remove a newer entry for the same key when a removed entry settles late', async () => {
        const pinia = createPinia()
        const late = Promise.withResolvers<string>()
        const query = vi.fn(async () => 'fresh')
        const useLate = defineQuery({ key: ['late-settle'], query, gcTime: 1000 })
        function mountDefinedQuery() {
          return mount(
            defineComponent({
              render: () => null,
              setup() {
                useLate()
                return {}
              },
            }),
            { global: { plugins: [pinia, PiniaColada] } },
          )
        }

        const first = mountDefinedQuery()
        await flushPromises()
        const cache = useQueryCache(pinia)
        expect(cache.get(['late-settle'])?.state.value.data).toBe('fresh')

        // A refetch keeps the success status, so garbage collection doesn't abort it.
        // NOTE: the refetch goes through the query store, not the defined query return.
        query.mockImplementationOnce(() => late.promise)
        const oldEntry = cache.get(['late-settle'])!
        const lateCall = cache.fetch(oldEntry)
        await flushPromises()
        // unmount schedules GC for the entry with a pending refetch
        first.unmount()
        await flushPromises()
        vi.advanceTimersByTime(1000)
        expect(cache.get(['late-settle'])).toBeUndefined()

        const second = mountDefinedQuery()
        await flushPromises()
        const newEntry = cache.get(['late-settle'])
        expect(newEntry?.state.value.data).toBe('fresh')

        // Settling the removed entry schedules another GC timer for the same key.
        late.resolve('late')
        await lateCall.catch(() => {})
        await flushPromises()
        vi.advanceTimersByTime(1000)

        expect(cache.get(['late-settle'])).toBe(newEntry)
        second.unmount()
      })

      // https://github.com/posva/pinia-colada/issues/646
      it('keeps loadNextPage working when remounted after it was garbage collected', async () => {
        const pinia = createPinia()
        const useFeed = defineQuery(() =>
          useInfiniteQuery({
            key: ['feed'],
            query: async ({ pageParam }: { pageParam: number }) => [pageParam],
            initialPageParam: 1,
            getNextPageParam: (lastPage) => lastPage[0]! + 1,
            gcTime: 1000,
          }),
        )
        function mountDefinedQuery() {
          let returned!: ReturnType<typeof useFeed>
          const wrapper = mount(
            defineComponent({
              render: () => null,
              setup() {
                returned = useFeed()
                return {}
              },
            }),
            { global: { plugins: [pinia, PiniaColada] } },
          )
          return { wrapper, returned }
        }

        const first = mountDefinedQuery()
        await flushPromises()

        first.wrapper.unmount()
        vi.advanceTimersByTime(1000)

        const { returned } = mountDefinedQuery()
        await flushPromises()
        expect(returned.hasNextPage.value).toBe(true)

        await returned.loadNextPage()
        await flushPromises()
        expect(returned.data.value?.pages).toHaveLength(2)
      })

      // NOTE: not sure if worth it, defineQuery should be used sparingly
      it.todo('stops the effect after gcTime if no active query is left')
    })

    describe('with effect scope', () => {
      let app: App
      function todoListDefineQuery(key?: any) {
        return defineQuery(() => {
          const query = useQuery({
            key: key || ['todos'],
            gcTime: 1000,
            query: vi.fn(async () => {
              return 'todos'
            }),
          })
          return { ...query }
        })
      }
      beforeEach(() => {
        const pinia = createPinia()
        app = createApp({ render: () => null })
          .use(pinia)
          .use(PiniaColada, {})
        app.mount(document.createElement('div'))
      })
      afterEach(() => {
        app?.unmount()
      })

      it('deletes the cache once the scope is stoped after the delay', async () => {
        await app.runWithContext(async () => {
          const useTodoList = todoListDefineQuery()
          const scope = effectScope()
          scope.run(useTodoList)
          await flushPromises()

          const cache = useQueryCache()
          expect(cache.getQueryData(['todos'])).toBe('todos')

          scope.stop()
          vi.advanceTimersByTime(999)
          // still there
          expect(cache.getQueryData(['todos'])).toBe('todos')
          vi.advanceTimersByTime(1)
          expect(cache.getQueryData(['todos'])).toBeUndefined()
        })
      })

      it('moves the remaining scope to a new key after the first scope stops', async () => {
        await app.runWithContext(async () => {
          const key = ref(1)
          const useTodoList = todoListDefineQuery(() => [key.value])
          const first = effectScope()
          const second = effectScope()
          first.run(useTodoList)
          second.run(useTodoList)
          await flushPromises()
          const cache = useQueryCache()

          first.stop()
          key.value = 2
          await flushPromises()
          expect(cache.get([1])?.active).not.toBe(true)
          expect(cache.get([2])?.active).toBe(true)

          second.stop()
          vi.advanceTimersByTime(1000)
          expect(cache.getEntries()).toHaveLength(0)
        })
      })

      it('keeps the cache if the query is reused by a new scope before the delay', async () => {
        await app.runWithContext(async () => {
          const useTodoList = todoListDefineQuery()
          const scope1 = effectScope()
          scope1.run(useTodoList)
          await flushPromises()
          const cache = useQueryCache()
          expect(cache.getQueryData(['todos'])).toBe('todos')

          scope1.stop()
          vi.advanceTimersByTime(999)
          // still there
          expect(cache.getQueryData(['todos'])).toBe('todos')

          const scope2 = effectScope()
          scope2.run(useTodoList)

          vi.advanceTimersByTime(1)
          // still there
          expect(cache.getQueryData(['todos'])).toBe('todos')
          // check that gcTime doesn't impact it
          vi.advanceTimersByTime(1000)
          expect(cache.getQueryData(['todos'])).toBe('todos')
          scope2.stop()
          vi.advanceTimersByTime(999)
          expect(cache.getQueryData(['todos'])).toBe('todos')
          vi.advanceTimersByTime(1)
          expect(cache.getQueryData(['todos'])).toBeUndefined()
        })
      })

      it('deletes the cache of an old key while the scope is active', async () => {
        await app.runWithContext(async () => {
          const key = ref(1)
          const useTodoList = todoListDefineQuery(() => [key.value])
          const scope1 = effectScope()
          scope1.run(useTodoList)
          const cache = useQueryCache()

          await flushPromises()
          expect(cache.getQueryData([1])).toBe('todos')

          // trigger a new entry
          key.value = 2

          // let the query finish
          await flushPromises()

          expect(cache.getQueryData([2])).toBe('todos')
          // still not deleted
          expect(cache.getQueryData([1])).toBe('todos')

          // trigger cleanup
          vi.advanceTimersByTime(1000)
          expect(cache.getQueryData([1])).toBeUndefined()
        })
      })

      it('keeps the cache if the query key changes before the delay', async () => {
        await app.runWithContext(async () => {
          const key = ref(1)
          const useTodoList = todoListDefineQuery(() => [key.value])
          const scope1 = effectScope()
          scope1.run(useTodoList)
          const cache = useQueryCache()

          await flushPromises()
          expect(cache.getQueryData([1])).toBe('todos')

          // trigger a new entry
          key.value = 2

          // let the query finish
          await flushPromises()

          // check the values are still there
          expect(cache.getQueryData([1])).toBe('todos')
          expect(cache.getQueryData([2])).toBe('todos')

          vi.advanceTimersByTime(999)
          expect(cache.getQueryData([1])).toBe('todos')

          // go back to 1
          key.value = 1
          await flushPromises()

          // should not have deleted it
          expect(cache.getQueryData([1])).toBe('todos')
          expect(cache.getQueryData([2])).toBe('todos')
        })
      })
    })
  })

  describe('hmr', () => {
    // TODO: it would be nice to have this but not needed: it's better to fetch
    // an extra time during dev than not
    it.todo('does not refetch if the component changes', async () => {
      const query = vi.fn(async () => 42)
      const useMyQuery = defineQuery({ key: ['id'], query, staleTime: 10_000 })
      const component = defineComponent({
        render: () => null,
        setup() {
          useMyQuery()
          return {}
        },
        // to simulate HMR, the HMR id is stable across remounts
        __hmrId: 'some-id',
      })

      const pinia = createPinia()
      const w1 = mount(component, { global: { plugins: [pinia, PiniaColada] } })
      // simulate the wait of things to settle but do not let staleTime pass
      await flushPromises()

      mount(component, { global: { plugins: [pinia, PiniaColada] } })
      w1.unmount()
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(1)
    })

    it('avoids refetching when a query is within a component of v-for', async () => {
      const query = vi.fn(async () => 42)
      const useMyQuery = defineQuery({ key: ['id'], query, staleTime: 1000 })

      const ArtworkCard = defineComponent({
        render: () => null,
        setup() {
          return { ...useMyQuery() }
        },
      })

      mount(
        defineComponent({
          components: { ArtworkCard },
          __hmrId: 'hmr-id',
          template: `<div><ArtworkCard v-for="i in 10" :key="i" /></div>`,
        }),
        {
          global: {
            plugins: [createPinia(), PiniaColada],
          },
        },
      )

      await flushPromises()

      expect(query).toHaveBeenCalledTimes(1)
    })
  })
})
