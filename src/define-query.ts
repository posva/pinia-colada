import { getCurrentInstance, getCurrentScope, onScopeDispose, toValue, watch } from 'vue'
import type { tErrorSymbol, UseQueryOptions } from './query-options'
import { currentDefineQueryEntry, useQueryCache } from './query-store'
import type { QueryCache, UseQueryEntry } from './query-store'
import type { ErrorDefault } from './types-extension'
import type { UseQueryReturn } from './use-query'
import { useQuery } from './use-query'
import { noop } from './utils'
import { diagnostics } from './diagnostics'
import type { _RemoveMaybeRef } from './utils'

/**
 * Options to define a query with `defineQuery()`. Similar to
 * {@link UseQueryOptions} but disallows reactive values as `defineQuery()` is
 * used outside of an effect scope.
 */
export type DefineQueryOptions<
  TData = unknown,
  TError = ErrorDefault,
  TDataInitial extends TData | undefined = undefined,
> = _RemoveMaybeRef<
  UseQueryOptions<TData, TError, TDataInitial>,
  typeof tErrorSymbol | 'initialData' | 'placeholderData'
>

/**
 * State of each defined query per cache: `[hasBeenEnsured, refCount]`. The
 * `refCount` allows pausing the scope when the defined query is not used anymore.
 */
const statesByCache = new WeakMap<QueryCache, WeakMap<object, [boolean, number]>>()

/**
 * Define a query with the given options. Similar to `useQuery(options)` but
 * allows you to reuse **all** of the query state in multiple places. It only
 * allow static values in options. If you need dynamic values, use the function
 * version.
 *
 * @param options - the options to define the query
 *
 * @example
 * ```ts
 * const useTodoList = defineQuery({
 *   key: ['todos'],
 *   query: () => fetch('/api/todos', { method: 'GET' }),
 * })
 * ```
 */
export function defineQuery<TData, TError = ErrorDefault>(
  options: DefineQueryOptions<TData, TError>,
): () => UseQueryReturn<TData, TError>

/**
 * Define a query with a setup function. Allows to return arbitrary values from
 * the query function, create contextual refs, rename the returned values, etc.
 * The setup function will be called only once, like stores, and **must be
 * synchronous**.
 *
 * @param setup - a function to setup the query
 *
 * @example
 * ```ts
 * const useFilteredTodos = defineQuery(() => {
 *   const todoFilter = ref<'all' | 'finished' | 'unfinished'>('all')
 *   const { data, ...rest } = useQuery({
 *    key: ['todos', { filter: todoFilter.value }],
 *     query: () =>
 *       fetch(`/api/todos?filter=${todoFilter.value}`, { method: 'GET' }),
 *   })
 *   // expose the todoFilter ref and rename data for convenience
 *   return { ...rest, todoList: data, todoFilter }
 * })
 * ```
 */
export function defineQuery<T>(setup: () => T): () => T
export function defineQuery(optionsOrSetup: DefineQueryOptions | (() => unknown)): () => unknown {
  const setupFn =
    typeof optionsOrSetup === 'function' ? optionsOrSetup : () => useQuery(optionsOrSetup)

  const stateKey = {}
  return () => {
    const queryCache = useQueryCache()
    const currentScope = getCurrentInstance() || getCurrentScope()
    if (process.env.NODE_ENV !== 'production' && currentDefineQueryEntry) {
      diagnostics.PINIA_COLADA_R0011()
    }
    const [entries, ret, scope, isPaused] = queryCache.ensureDefinedQuery(setupFn)

    // per app: on the server, each request has its own cache
    let cacheStates = statesByCache.get(queryCache)
    if (!cacheStates) statesByCache.set(queryCache, (cacheStates = new WeakMap()))
    const definedState = cacheStates.get(stateKey) ?? [false, 0]
    cacheStates.set(stateKey, definedState)

    // subsequent calls to the composable returned by useQuery will not trigger the `useQuery()`,
    // this ensures the refetchOnMount option is respected
    if (definedState[0]) {
      entries.forEach(([{ value: entry }, enabled]) => {
        // since defined query can be activated multiple times without executing useQuery,
        // we need to execute it here too
        if (entry.options?.refetchOnMount && enabled()) {
          if (toValue(entry.options.refetchOnMount) === 'always') {
            // we catch the error to avoid unhandled rejections
            queryCache.fetch(entry).catch(noop)
          } else {
            queryCache.refresh(entry).catch(noop)
          }
        }
      })
    }
    definedState[0] = true

    if (currentScope) {
      definedState[1]++
      // one consumer per useQuery() so each entry knows if this caller enables it
      const consumers = entries.map(([, enabled]) => ({ owner: currentScope, enabled }))
      let trackedEntries: UseQueryEntry[] = []
      // The setup runs once, but each caller needs a watcher in its own scope to follow key changes.
      watch(
        () => entries.map(([entry]) => entry.value),
        (entries) => {
          // track first: an entry can move to another useQuery() and must not be aborted
          entries.forEach((entry, i) => queryCache.track(entry, consumers[i]))
          trackedEntries.forEach((entry, i) => {
            if (entry !== entries[i]) queryCache.untrack(entry, consumers[i])
          })
          trackedEntries = entries
        },
        { immediate: true },
      )
      onScopeDispose(() => {
        // Computeds may point to a new key before this watcher runs.
        // Dispose the entries this caller actually tracked without evaluating a pending key change.
        trackedEntries.forEach((entry, i) => queryCache.untrack(entry, consumers[i]))
        if (--definedState[1] < 1) {
          scope.pause()
          isPaused.value = true
        }
      })
    }

    return ret
  }
}
