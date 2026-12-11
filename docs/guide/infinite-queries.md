# Infinite Queries

Infinite queries let you load and merge multiple pages into a **single cache entry**.

This is different from paginated queries with `useQuery()` where each page is a separate cache entry (page is part of the `key`).

If you haven’t read it yet, start with [Paginated Queries](./paginated-queries.md).

## When to use

`useInfiniteQuery()` isn't for every use case. It’s ideal when:

- you want infinite scrolling / "load more" behavior (most common)
- you want all loaded pages to be invalidated/refetched as one unit
- you don't want pages to be garbage-collected independently

## Key design

With infinite queries, **the page/cursor is not part of the query key**.

Put _filters_ in the key (search text, sort order, user id…), but not the `pageParam`:

```ts
useInfiniteQuery({
  key: () => ['feed', { search: search.value }],
  // ...
})
```

Changing the key resets the infinite query as it creates a new cache entry.

## Page-based example

```ts
import { useInfiniteQuery } from '@pinia/colada'

const {
  data,
  asyncStatus,
  hasNextPage,
  loadNextPage,
} = useInfiniteQuery({
  key: ['feed'],
  initialPageParam: 1,
  query: ({ pageParam }) => fetch(`/api/feed?page=${pageParam}`).then(r => r.json()),
  getNextPageParam: (lastPage) => lastPage.nextPage ?? null,
})
```

The result is shaped like:

- `data.value.pages`: array of pages
- `data.value.pageParams`: the associated params used to fetch each page

Each time you call `loadNextPage()`, the new page is merged into the same cache entry as the key is the same.

To make it work, you must define how to get the next page param with `getNextPageParam` (or `getPreviousPageParam` for backward pagination). In this example, we use the key `nextPage` from the latest response.

So, the API returns something like:

```json
{
  "items": [/* page items */],
  "nextPage": 2
}
```

When `nextPage` is `null`, `hasNextPage` becomes `false` and `loadNextPage()` does nothing.

## Cursor-based example

If your API returns a cursor, you can use that as the page param instead of a page number:

```ts
useInfiniteQuery({
  key: ['notifications'],
  initialPageParam: null as string | null,
  query: ({ pageParam }) => api.listNotifications({ cursor: pageParam }),
  getNextPageParam: (lastPage) => lastPage.nextCursor ?? null,
})
```

## Load more example

You may want a feed-like behavior where you load more items as the user scrolls down. This can be achieved using an `IntersectionObserver` that triggers `loadNextPage()` when the user scrolls near the bottom of the list.

```vue twoslash
<script setup lang="ts">
import { useTemplateRef, watch, onWatcherCleanup } from 'vue'
import { useInfiniteQuery } from '@pinia/colada'

const {
  data: facts,
  loadNextPage,
  hasNextPage,
} = useInfiniteQuery({
  key: ['feed'],
  query: async ({ pageParam }) => fetch(`/api/feed?page=${pageParam}&limit=10`).then(r => r.json()),
  initialPageParam: 1,
  getNextPageParam: (lastPage) => (lastPage.nextPageUrl ? lastPage.currentPage + 1 : null),
})

const loadMoreTrigger = useTemplateRef<HTMLElement>('loadMoreTrigger')

watch(loadMoreTrigger, (el) => {
  if (!el) return
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries[0]?.isIntersecting) {
        loadNextPage()
      }
    },
    {
      rootMargin: '300px',
      threshold: [0],
    },
  )
  observer.observe(el)
  onWatcherCleanup(() => {
    observer.disconnect()
  })
})
</script>

<template>
  <ul>
    <li v-for="item in (facts?.pages ?? []).flatMap(page => page.items)" :key="item.id">
      {{ item.text }}
    </li>
  </ul>
  <div ref="loadMoreTrigger" v-if="hasNextPage">Loading more...</div>
</template>
```

## Limiting memory with `maxPages`

For very long feeds (or chat-like UIs), you can keep only a fixed number of pages in memory:

```ts
useInfiniteQuery({
  key: ['chat', conversationId],
  initialPageParam: 1,
  maxPages: 10,
  // ...
})
```

This will keep only the 10 most recent pages in memory. When a new page is loaded, the oldest page is removed from the cache.

## Invalidation and refetch

Invalidating the infinite query invalidates the **whole entry**. Every refetch (`refetch()`, invalidation, `refetchOnWindowFocus`, etc.) reloads the loaded pages one after the other, starting from the first page param. If `getNextPageParam()` returns `null` before the last loaded page, the remaining pages are removed.

### When loading a page fails

If `loadNextPage()` or `loadPreviousPage()` fails, the query has an `error` and `data` keeps the pages that were already loaded. A refetch does not load the failed page: it reloads the loaded pages. To load the failed page again, call `loadNextPage()` or `loadPreviousPage()` again. The [retry plugin](../plugins/official/retry.md#infinite-queries) does this automatically.

## Reusing infinite queries

Like [`defineQueryOptions()`](./queries.md#Organizing-Queries), `defineInfiniteQueryOptions()` lets you define an infinite query once and reuse it. Its options work with the query cache like the options of a regular query: `ensure()` creates the entry and `refresh()` or `fetch()` loads its pages. For example, to [prefetch](../cookbook/prefetching.md) the first page in a loader or a navigation guard:

```ts
import { defineInfiniteQueryOptions, useQueryCache } from '@pinia/colada'

export const itemsQuery = defineInfiniteQueryOptions((listId: string) => ({
  key: ['lists', listId, 'items'],
  initialPageParam: 1,
  query: ({ pageParam }) => fetchItems(listId, pageParam),
  getNextPageParam: (lastPage) => lastPage.nextPage ?? null,
}))

// in a loader
const queryCache = useQueryCache()
await queryCache.refresh(queryCache.ensure(itemsQuery(to.params.id)))
```

Then pass the same options to `useInfiniteQuery()`. It reuses the pages in the cache and gives you `loadNextPage()`:

```ts
const { data, loadNextPage, hasNextPage } = useInfiniteQuery(() => itemsQuery(route.params.id))
```

The key is typed, so `queryCache.getQueryData(itemsQuery(id).key)` returns the pages with the correct type and `queryCache.setQueryData(itemsQuery(id).key, data)` only accepts data with the shape `{ pages, pageParams }`.

## SSR

SSR works like any other query: the infinite query is serialized as one entry. Typically you’ll prefetch the initial page, [like in a loader](#Reusing-infinite-queries), and optionally load more pages server-side if your UI requires it.
