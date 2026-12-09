import { computed, type EffectScope, shallowRef, toValue, type ShallowRef } from 'vue'
import type { tErrorSymbol, UseQueryFnContext, UseQueryOptions } from './query-options'
import { useQuery } from './use-query'
import type { UseQueryReturn } from './use-query'
import type { ErrorDefault } from './types-extension'
import { useQueryCache, type QueryCache, type UseQueryEntry } from './query-store'
import { noop, toValueWithArgs } from './utils'
import type { _RemoveMaybeRef } from './utils'
import type { EntryKey, EntryKeyTagged } from './entry-keys'
import { diagnostics } from './diagnostics'

/**
 * Structure of data stored for infinite queries.
 */
export interface UseInfiniteQueryData<TData, TPageParam> {
  /**
   * Each page of data fetched in order.
   */
  pages: TData[]

  /**
   * Each page parameter used to fetch the corresponding page in the same order.
   */
  pageParams: TPageParam[]
}

export interface UseInfiniteQueryFnContext<
  TData,
  TError,
  TDataInitial extends TData | undefined = undefined,
  TPageParam = unknown,
> extends UseQueryFnContext<TData, TError, TDataInitial> {
  /**
   * The page parameter for the current fetch.
   */
  pageParam: TPageParam
}

/**
 * Options for {@link useInfiniteQuery}.
 *
 */
export interface UseInfiniteQueryOptions<
  TData,
  TError,
  TPageParam,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined,
> extends Omit<
  UseQueryOptions<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>,
  'query' | 'key'
> {
  key: UseQueryOptions<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>['key']

  /**
   * The function that will be called to fetch the data. It **must** be async.
   */
  query: (
    // NOTE: we can't use TData in the argument because it's used from the return type
    // https://github.com/microsoft/TypeScript/issues/49618
    // https://github.com/microsoft/TypeScript/issues/47599
    context: UseInfiniteQueryFnContext<
      UseInfiniteQueryData<unknown, TPageParam>,
      TError,
      TDataInitial,
      TPageParam
    >,
  ) => Promise<TData>

  /**
   * Initial page parameter or function returning it. It's passed to the query
   */
  initialPageParam: TPageParam | (() => TPageParam)

  /**
   * Maximum number of pages to keep in the cache. Old pages will be removed
   * from the cache when new pages are added. If not set, all pages will
   * be kept.
   */
  maxPages?: number

  /**
   * Function to get the next page parameter based on the last page and all
   * pages fetched so far. If it returns `undefined` or `null`, it will
   * consider there are no more pages to fetch.
   */
  getNextPageParam: (
    lastPage: NoInfer<TData>,
    allPages: NoInfer<TData>[],
    lastPageParam: NoInfer<TPageParam>,
    allPageParams: NoInfer<TPageParam>[],
  ) => NoInfer<TPageParam> | undefined | null

  /**
   * Function to get the previous page parameter based on the first page and
   * all pages fetched so far. If it returns `undefined` or `null`, it will
   * consider there are no more pages to fetch.
   */
  getPreviousPageParam?: (
    firstPage: TData,
    allPages: TData[],
    firstPageParam: TPageParam,
    allPageParams: TPageParam[],
  ) => TPageParam | undefined | null

  // TODO: placeholderData should be adapted to infinite queries
  // TODO: initialData should be adapted to infinite queries
}

/**
 * Options to define an infinite query with `defineInfiniteQueryOptions()`.
 * Similar to {@link UseInfiniteQueryOptions} but disallows reactive values.
 */
export type DefineInfiniteQueryOptions<
  TData = unknown,
  TError = ErrorDefault,
  TPageParam = unknown,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined = undefined,
> = _RemoveMaybeRef<
  UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>,
  typeof tErrorSymbol | 'initialData' | 'placeholderData'
>

/**
 * Options for {@link UseInfiniteQueryReturn.loadNextPage} and
 * {@link UseInfiniteQueryReturn.loadPreviousPage}.
 */
export interface UseInfiniteQueryLoadMoreOptions {
  /**
   * Whether to throw an error if the fetch fails.
   *
   * @default false
   */
  throwOnError?: boolean

  /**
   * Whether to cancel an ongoing refetch when a new one is triggered.
   * If set to `false`, a new load will be ignored if there's already one in
   * progress.
   *
   * @default true
   */
  cancelRefetch?: boolean
}

export interface UseInfiniteQueryReturn<
  TData = unknown,
  TError = ErrorDefault,
  TPageParam = unknown,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined = undefined,
> extends UseQueryReturn<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial> {
  /**
   * Whether there is a next page to load. Defined based on the result of
   * {@link UseInfiniteQueryOptions.getNextPageParam}.
   */
  hasNextPage: ShallowRef<boolean>

  /**
   * Load the next page of data. If it fails, call it again to load the same
   * page: a refetch reloads only the pages already loaded.
   */
  loadNextPage: (options?: UseInfiniteQueryLoadMoreOptions) => Promise<unknown>

  /**
   * Whether there is a previous page to load. Defined based on the result of
   * {@link UseInfiniteQueryOptions.getPreviousPageParam}.
   */
  hasPreviousPage: ShallowRef<boolean>

  /**
   * Load the previous page of data. If it fails, call it again to load the
   * same page: a refetch reloads only the pages already loaded.
   * Requires {@link UseInfiniteQueryOptions.getPreviousPageParam} to be defined.
   */
  loadPreviousPage: (options?: UseInfiniteQueryLoadMoreOptions) => Promise<unknown>
}

/**
 * Page to load in a single fetch: 1 for the next page, -1 for the previous
 * one. Without it, a fetch reloads every cached page.
 *
 * @internal
 */
type PageDirection = 1 | -1

/**
 * Extensions added to the query entry for infinite queries. These are used to
 * store the next and previous page parameters and whether there are next or
 * previous pages. They are created in the cache when the entry is created and
 * updated when the query is fetched.
 */
type UseInfiniteQueryExtensions<TPageParam> = Pick<
  UseInfiniteQueryReturn,
  'hasNextPage' | 'hasPreviousPage'
> & {
  /**
   * The next page parameter, computed based on the last page and all pages fetched
   *
   * @internal
   */
  nextPageParam: ShallowRef<TPageParam | null | undefined>

  /**
   * The previous page parameter, computed based on the first page and all pages fetched
   *
   * @internal
   */
  previousPageParam: ShallowRef<TPageParam | null | undefined>
}

/**
 * Type guard to check if a query entry is an infinite query entry.
 *
 * @param entry - The query entry to check.
 *
 * @internal
 */
function isInfiniteQueryEntry(
  entry: UseQueryEntry<unknown, unknown, unknown>,
): entry is UseQueryEntry<UseInfiniteQueryData<unknown, unknown>, unknown, any> & {
  ext: UseInfiniteQueryExtensions<unknown>
} {
  return !!entry.meta.__i
}

const installedMap = new WeakMap()
function PiniaColadaInfiniteQueryPlugin(scope: EffectScope, queryCache: QueryCache) {
  if (!installedMap.has(queryCache)) {
    queryCache.$onAction(({ name, args, after }) => {
      if (name === 'extend') {
        const [entry] = args
        if (isInfiniteQueryEntry(entry)) {
          scope.run(() => {
            createInfiniteQueryEntryExtensions(entry.ext)
          })
          computePageParams(entry)
        }
      } else if (name === 'setEntryState') {
        const [entry] = args
        // entries created by setQueryData() are extended later, on ensure()
        if (isInfiniteQueryEntry(entry) && entry.ext.nextPageParam) {
          after(() => computePageParams(entry))
        }
      }
    }, true)

    installedMap.set(queryCache, true)
  }
}

/**
 * Creates the extensions for an infinite query entry. These are used to store the
 * next and previous page parameters and whether there are next or previous pages.
 *
 * @param extensions - The extensions object to create.
 * @internal
 */
function createInfiniteQueryEntryExtensions(extensions: UseInfiniteQueryExtensions<unknown>): void {
  extensions.nextPageParam = shallowRef<unknown | null | undefined>()
  extensions.hasNextPage = computed(() => extensions.nextPageParam.value != null)
  extensions.previousPageParam = shallowRef<unknown | null | undefined>()
  extensions.hasPreviousPage = computed(() => extensions.previousPageParam.value != null)
}

/**
 * Computes the next and previous page params of an infinite query entry from its data.
 *
 * @param entry - The infinite query entry.
 * @param data - The data to use, defaults to the entry's current data.
 * @internal
 */
function computePageParams<
  TData,
  TError,
  TPageParam,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined,
>(
  entry: UseQueryEntry<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial> | undefined,
  data = entry?.state.value.data,
): void {
  if (!entry?.options) return
  const opts = entry.options as UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>
  const exts = entry.ext as unknown as UseInfiniteQueryExtensions<TPageParam>
  const hasPages = data && data.pages.length > 0

  exts.nextPageParam.value = hasPages
    ? opts.getNextPageParam(
        data.pages.at(-1)!,
        data.pages,
        data.pageParams.at(-1)!,
        data.pageParams,
      )
    : null
  exts.previousPageParam.value = hasPages
    ? opts.getPreviousPageParam?.(
        data.pages.at(0)!,
        data.pages,
        data.pageParams.at(0)!,
        data.pageParams,
      )
    : null
}

/**
 * Sets the data of an infinite query entry in the cache. Unlike {@link QueryCache.setQueryData | `queryCache.setQueryData()`},
 * this function properly marks the entry as an infinite query and initializes the
 * infinite query extensions (`hasNextPage`, `hasPreviousPage`, etc.).
 *
 * Use this when you need to set infinite query data before `useInfiniteQuery()` is mounted
 * (e.g. optimistic updates from a mutation on a different page).
 *
 * @param queryCache - The query cache instance
 * @param key - The key of the infinite query
 * @param data - The data to set, or an updater function
 */
export function setInfiniteQueryData<TData = unknown, TError = ErrorDefault, TPageParam = unknown>(
  queryCache: QueryCache,
  key: EntryKeyTagged<UseInfiniteQueryData<TData, TPageParam>, TError> | EntryKey,
  data:
    | UseInfiniteQueryData<TData, TPageParam>
    | ((
        oldData: UseInfiniteQueryData<TData, TPageParam> | undefined,
      ) => UseInfiniteQueryData<TData, TPageParam>),
): void {
  // Register the infinite query plugin (idempotent) so `ensure` creates
  // the extra properties like hasNextPage, etc
  PiniaColadaInfiniteQueryPlugin(queryCache._s, queryCache)

  // Delegate to setQueryData for entry creation, state setting, and reactivity
  queryCache.setQueryData(key, data)

  // Mark the entry as an infinite query so the plugin recognizes it
  queryCache.get(key)!.meta.__i = 1
}

/**
 * Loads the pages of an infinite query entry. Loads a single page when a
 * `direction` is given, or the first page if there is no data. Reloads every
 * cached page otherwise.
 *
 * @param opts - options of the infinite query
 * @param context - context of the current fetch
 * @param direction - page to load in this fetch
 * @internal
 */
async function loadPages<
  TData,
  TError,
  TPageParam,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined,
>(
  opts: UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>,
  context: UseQueryFnContext<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>,
  direction?: PageDirection,
): Promise<UseInfiniteQueryData<TData, TPageParam>> {
  const { entry } = context
  const exts = entry.ext as unknown as UseInfiniteQueryExtensions<TPageParam>
  const { data } = entry.state.value

  let pages: TData[]
  let pageParams: TPageParam[]
  let pageParam: TPageParam | null | undefined

  if (!direction && data?.pages.length) {
    const pagesToRefetch = data.pages.length
    pages = []
    pageParams = []
    pageParam = data.pageParams[0]!

    for (let i = 0; i < pagesToRefetch; i++) {
      // oxlint-disable-next-line no-await-in-loop -- Each page needs the previous result.
      const page = await opts.query({
        ...context,
        pageParam,
      })

      pages.push(page)
      pageParams.push(pageParam)

      if (i < pagesToRefetch - 1) {
        const nextParam = opts.getNextPageParam(page, pages, pageParam, pageParams)

        if (nextParam == null) {
          break
        }
        pageParam = nextParam
      }
    }
  } else {
    // no data yet: load the first page
    direction ||= 1

    if (process.env.NODE_ENV !== 'production') {
      if (direction < 0 && !opts.getPreviousPageParam) {
        // calling the diagnostic reports it (console.warn) before throwing
        throw diagnostics.PINIA_COLADA_R0008()
      }
    }

    computePageParams(entry, data)

    pageParam = (direction > 0 ? exts.nextPageParam : exts.previousPageParam).value

    // there is nothing to load
    if (pageParam == null && data) {
      return data
    }

    pageParam ??= toValue(opts.initialPageParam)

    const page = await opts.query({
      ...context,
      pageParam,
    })

    // we create copies to ensure the old versions are preserved
    // where they are needed (e.g. devtools)
    pages = data?.pages.slice() ?? []
    pageParams = data?.pageParams.slice() ?? []

    const arrayMethod = direction > 0 ? 'push' : 'unshift'
    pages[arrayMethod](page)
    pageParams[arrayMethod](pageParam)
  }

  if (opts.maxPages && pages.length > opts.maxPages) {
    if (direction === -1) {
      // loading previous pages: remove the newest pages
      pages.splice(opts.maxPages)
      pageParams.splice(opts.maxPages)
    } else {
      // remove the oldest pages
      pages.splice(0, pages.length - opts.maxPages)
      pageParams.splice(0, pageParams.length - opts.maxPages)
    }
  }

  return { pages, pageParams }
}

/**
 * Store and merge paginated data into a single cache entry. Allows to handle
 * infinite scrolling.
 *
 * @param options - Options to configure the infinite query.
 */
export function useInfiniteQuery<
  TData,
  TError = ErrorDefault,
  TPageParam = unknown,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined = undefined,
>(
  options: UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>,
): UseInfiniteQueryReturn<TData, TError, TPageParam, TDataInitial>

/**
 * Store and merge paginated data into a single cache entry. Allows to handle
 * infinite scrolling. Accepts a getter returning options defined with
 * {@link defineInfiniteQueryOptions}.
 *
 * @param options - A getter that returns the infinite query options.
 */
export function useInfiniteQuery<
  TData,
  TError = ErrorDefault,
  TPageParam = unknown,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined = undefined,
>(
  options: () => DefineInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>,
): UseInfiniteQueryReturn<TData, TError, TPageParam, TDataInitial>

export function useInfiniteQuery<
  TData,
  TError = ErrorDefault,
  TPageParam = unknown,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined = undefined,
>(
  options:
    | UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>
    // NOTE: not true technically but makes typing easier while being correct
    | (() => UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>),
): UseInfiniteQueryReturn<TData, TError, TPageParam, TDataInitial> {
  const queryCache = useQueryCache()
  // adds hasNextPage and hasPreviousPage to the entry when it's created in the cache
  PiniaColadaInfiniteQueryPlugin(queryCache._s, queryCache)

  let entry:
    | UseQueryEntry<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>
    | undefined

  const query = useQuery<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>(
    // @ts-expect-error: FIXME: mismatch with TDataInitial and undefined somewhere
    () => {
      const opts = toValueWithArgs(options)
      const key = toValue(opts.key)
      entry = queryCache.get(key)
      return {
        ...opts,
        key,
        query: (
          context: UseQueryFnContext<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>,
        ) => {
          entry = context.entry
          return loadPages(opts, context)
        },

        meta: {
          ...toValue(opts.meta),
          __i: 1,
        },
      }
      // satisfies DefineQueryOptions<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>
    },
  )

  // if we have initial data, we need to set the next and previous page params
  computePageParams(entry)

  async function loadPage(
    direction: PageDirection,
    { throwOnError, cancelRefetch = true }: UseInfiniteQueryLoadMoreOptions = {},
  ): Promise<unknown> {
    const opts = toValueWithArgs(options)
    const entry = queryCache.get(toValue(opts.key))
    if (!entry) {
      if (process.env.NODE_ENV !== 'production') {
        diagnostics.PINIA_COLADA_R0009({ direction: direction < 0 ? 'previous' : 'next' })
      }
      return null
    }

    // cancel and reuse
    if (!cancelRefetch && entry.pending) {
      return entry.pending.refreshCall
    }

    // retries replay these options and load the same page again
    return queryCache
      .fetch(entry, {
        ...entry.options!,
        query: (context) => loadPages(opts, context as any, direction),
      })
      .catch(throwOnError ? undefined : noop)
  }

  // @ts-expect-error: the query contains the missing properties
  // and it's safer to add them in a plugin because they get scoped per entry
  return {
    ...query,
    loadNextPage: (options?: UseInfiniteQueryLoadMoreOptions) => loadPage(1, options),
    loadPreviousPage: (options?: UseInfiniteQueryLoadMoreOptions) => loadPage(-1, options),
  }
}
