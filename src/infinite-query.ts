import { computed, toValue, type ShallowRef } from 'vue'
import type { tErrorSymbol, UseQueryFnContext, UseQueryOptions } from './query-options'
import { useQuery } from './use-query'
import type { UseQueryReturn } from './use-query'
import type { ErrorDefault } from './types-extension'
import { useQueryCache, type QueryCache } from './query-store'
import { noop, toValueWithArgs } from './utils'
import type { _RemoveMaybeRef } from './utils'
import type { EntryKey, EntryKeyTagged } from './entry-keys'
import { diagnostics } from './diagnostics'
import type {
  DefineInfiniteQueryOptionsTagged,
  defineInfiniteQueryOptions,
} from './define-infinite-query-options'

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
 * Options stored in the entry of an infinite query. `query` loads the pages and
 * `q` loads a single page.
 *
 * @internal
 */
type InfiniteQueryEntryOptions<TData, TError, TPageParam, TDataInitial> = UseInfiniteQueryOptions<
  TData,
  TError,
  TPageParam,
  // @ts-expect-error: TDataInitial is checked by the public types
  TDataInitial
> & {
  q: UseInfiniteQueryOptions<TData, TError, TPageParam, any>['query']
}

/**
 * Gets the page param to load the next or previous page.
 *
 * @param opts - options of the infinite query
 * @param data - current data of the entry
 * @param direction - page to load
 * @internal
 */
function getPageParam<TData, TPageParam>(
  opts: UseInfiniteQueryOptions<TData, any, TPageParam, any>,
  data: UseInfiniteQueryData<TData, TPageParam> | undefined,
  direction: PageDirection,
): TPageParam | null | undefined {
  if (!data?.pages.length) return null
  const { pages, pageParams } = data
  return direction > 0
    ? opts.getNextPageParam(pages.at(-1)!, pages, pageParams.at(-1)!, pageParams)
    : opts.getPreviousPageParam?.(pages[0]!, pages, pageParams[0]!, pageParams)
}

/**
 * Sets the data of an infinite query entry in the cache. Same as
 * {@link QueryCache.setQueryData | `queryCache.setQueryData()`} but typed for
 * infinite queries.
 *
 * Use this when you need to set infinite query data before `useInfiniteQuery()` is mounted
 * (e.g. optimistic updates from a mutation on a different page).
 *
 * @deprecated Use {@link QueryCache.setQueryData | `queryCache.setQueryData()`}
 * instead. It infers the infinite query data type from keys defined with
 * {@link defineInfiniteQueryOptions}.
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
  queryCache.setQueryData(key, data)
}

/**
 * Transforms infinite query options into query options whose query loads the
 * pages. Keeps the page query if the options are already transformed.
 *
 * @param opts - options of the infinite query
 * @internal
 */
export function toInfiniteQueryOptions<
  TData,
  TError,
  TPageParam,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined,
>(
  opts: UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>,
): DefineInfiniteQueryOptionsTagged<TData, TError, TPageParam, TDataInitial> {
  return {
    ...opts,
    q:
      opts.query === (loadPages as unknown)
        ? (opts as InfiniteQueryEntryOptions<TData, TError, TPageParam, TDataInitial>).q
        : opts.query,
    query: loadPages,
  } as never
}

/**
 * Loads the pages of an infinite query entry. Loads a single page when a
 * `direction` is given, or the first page if there is no data. Reloads every
 * cached page otherwise.
 *
 * @param context - context of the current fetch
 * @param direction - page to load in this fetch
 * @internal
 */
async function loadPages<TData, TError, TPageParam, TDataInitial>(
  context: UseQueryFnContext<UseInfiniteQueryData<TData, TPageParam>, TError, any>,
  direction?: PageDirection,
): Promise<UseInfiniteQueryData<TData, TPageParam>> {
  const { entry } = context
  const opts = entry.options as unknown as InfiniteQueryEntryOptions<
    TData,
    TError,
    TPageParam,
    TDataInitial
  >
  const { data } = entry.state.value
  // number of pages to reload
  const refetch = !direction && data?.pages.length
  direction ||= 1

  if (process.env.NODE_ENV !== 'production') {
    if (direction < 0 && !opts.getPreviousPageParam) {
      // calling the diagnostic reports it (console.warn) before throwing
      throw diagnostics.PINIA_COLADA_R0008()
    }
  }

  // we create copies to ensure the old versions are preserved
  // where they are needed (e.g. devtools)
  const pages = refetch ? [] : (data?.pages.slice() ?? [])
  const pageParams = refetch ? [] : (data?.pageParams.slice() ?? [])
  const add = direction > 0 ? 'push' : 'unshift'

  for (let i = 0; i < (refetch || 1); i++) {
    let pageParam: TPageParam | null | undefined
    if (pages.length) {
      pageParam = getPageParam(opts, { pages, pageParams }, direction)
      // there is nothing to load
      if (pageParam == null) break
    } else {
      pageParam = refetch ? data!.pageParams[0] : toValue(opts.initialPageParam)
    }

    // oxlint-disable-next-line no-await-in-loop -- Each page needs the previous result.
    pages[add](await opts.q({ ...context, pageParam: pageParam! }))
    pageParams[add](pageParam!)
  }

  const max = opts.maxPages || Infinity
  // loading previous pages keeps the oldest pages, otherwise the newest
  const [start, end] = direction > 0 ? [-max] : [0, max]
  return { pages: pages.slice(start, end), pageParams: pageParams.slice(start, end) }
}

/**
 * Store and merge paginated data into a single cache entry. Allows to handle
 * infinite scrolling. Accepts options defined with
 * {@link defineInfiniteQueryOptions} or a getter returning them.
 *
 * @param options - The infinite query options or a getter that returns them.
 */
export function useInfiniteQuery<
  TData,
  TError = ErrorDefault,
  TPageParam = unknown,
  TDataInitial extends UseInfiniteQueryData<TData, TPageParam> | undefined = undefined,
>(
  options:
    | DefineInfiniteQueryOptionsTagged<TData, TError, TPageParam, TDataInitial>
    | (() => DefineInfiniteQueryOptionsTagged<TData, TError, TPageParam, TDataInitial>),
): UseInfiniteQueryReturn<TData, TError, TPageParam, TDataInitial>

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
    | DefineInfiniteQueryOptionsTagged<TData, TError, TPageParam, TDataInitial>
    // NOTE: not true technically but makes typing easier while being correct
    | (() =>
        | UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>
        | DefineInfiniteQueryOptionsTagged<TData, TError, TPageParam, TDataInitial>),
): UseInfiniteQueryReturn<TData, TError, TPageParam, TDataInitial> {
  const queryCache = useQueryCache()
  const getOptions = () =>
    toValueWithArgs(options) as UseInfiniteQueryOptions<TData, TError, TPageParam, TDataInitial>

  const query = useQuery<UseInfiniteQueryData<TData, TPageParam>, TError, TDataInitial>(
    () => toInfiniteQueryOptions(getOptions()) as never,
  )

  // placeholder data is not in the entry: there is no page to load after it
  const hasPage = (direction: PageDirection) =>
    computed(
      () =>
        !query.isPlaceholderData.value &&
        getPageParam(getOptions(), query.data.value, direction) != null,
    ) as unknown as ShallowRef<boolean>

  async function loadPage(
    direction: PageDirection,
    { throwOnError, cancelRefetch = true }: UseInfiniteQueryLoadMoreOptions = {},
  ): Promise<unknown> {
    const entry = queryCache.get(toValue(getOptions().key))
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
        query: (context) => loadPages(context as never, direction),
      })
      .catch(throwOnError ? undefined : noop)
  }

  return {
    ...query,
    hasNextPage: hasPage(1),
    hasPreviousPage: hasPage(-1),
    loadNextPage: (options?: UseInfiniteQueryLoadMoreOptions) => loadPage(1, options),
    loadPreviousPage: (options?: UseInfiniteQueryLoadMoreOptions) => loadPage(-1, options),
  }
}
