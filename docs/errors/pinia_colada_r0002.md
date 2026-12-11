# PINIA_COLADA_R0002: the cache cannot be directly set

- Level: error (logged, dev only)

## What happened

The query cache or the mutation cache was replaced by assigning to it (e.g. `queryCache.caches = ...`). The caches are internal reactive structures that must be modified through the cache methods, never swapped out. **This will fail in production** where the development check (and its error message) is removed.

## How to fix it

Use the cache methods to modify entries instead of replacing the cache:

```ts
const queryCache = useQueryCache()

// ✅ modify data
queryCache.setQueryData(['todos'], newTodos)

// ✅ invalidate entries
queryCache.invalidateQueries({ key: ['todos'] })

// ❌ never replace the cache itself
queryCache.caches = new Map()
```

### Deleting entries completely

If you actually want to _remove_ entries from the cache (not just invalidate them), use `remove()` on the entries instead of clearing the cache. `remove()` takes a single entry, so combine it with `getEntries()` to delete one or many:

```ts
const queryCache = useQueryCache()

// remove a single entry by key (if it exists)
const entry = queryCache.get(['todos'])
if (entry) queryCache.remove(entry)

// remove every matching entry (omit the filter to clear everything)
// `active: false` alone still matches entries used by mounted but disabled
// `useQuery()` calls, so also require that no consumer is tracking the entry
for (const entry of queryCache.getEntries({
  key: ['todos'],
  active: false,
  predicate: (entry) => entry.deps.size === 0,
})) {
  queryCache.remove(entry)
}
```

Keep these pitfalls in mind:

- `remove()` clears the entry's garbage-collection timeout and deletes it from the cache, but it does **not** abort an in-flight request. Call `queryCache.cancel(entry)` (or `cancelQueries(filters)`) first if a fetch might still be pending.
- Removing an entry that is still in use, even by a disabled `useQuery()`, keeps it alive through the component's reference and lets it be recreated on the next access, so prefer `invalidateQueries()` for entries a mounted component still uses. See [Query Cache](/advanced/query-cache.md#combining-actions) for the same rule when clearing entries.
- `getEntries()` with no filter returns every entry, and `getEntries({ key: ['todos'] })` matches the key _and all its children_. Pass `exact: true` to match only the exact key.

## Common causes

- Trying to "reset" the cache by assigning a new object to it
- Spreading or cloning the cache store and writing it back
- State management devtools or plugins replacing store state wholesale (e.g. naive store `$patch`/hydration logic)
