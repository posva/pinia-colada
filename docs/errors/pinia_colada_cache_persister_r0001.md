# PINIA_COLADA_CACHE_PERSISTER_R0001: failed to persist the cache

- Level: error (dev only)

## What happened

The cache persister could not write the query cache to storage. This happens when `stringify()` throws (e.g. the cached data contains values JSON cannot represent) or when `storage.setItem()` throws or rejects (e.g. the storage quota was exceeded or storage is unavailable). No `onStringifyError` handler was configured, so the error is reported instead.

The in-memory cache is left untouched and the plugin retries on the next change. In production, there is no diagnostic: the error is passed to `console.error` unless you provide `onStringifyError`.

## How to fix it

Make the cache serializable with a codec like [devalue](https://github.com/sveltejs/devalue):

```ts
import { stringify } from 'devalue'
import { PiniaColadaCachePersister } from '@pinia/colada-plugin-cache-persister'

PiniaColadaCachePersister({
  stringify,
})
```

Or handle the failure yourself with `onStringifyError`:

```ts
PiniaColadaCachePersister({
  onStringifyError(error) {
    console.warn('Could not persist the query cache', error)
  },
})
```

If the storage quota is the cause, persist fewer entries with [`filter`](../plugins/official/cache-persister.md#Configuration) or move the cache to IndexedDB with the `storage` option.

## Common causes

- Cached data contains values `JSON.stringify()` cannot serialize, such as `BigInt` or circular references
- A custom `stringify` throws for some entries (e.g. a `toJSON()` that throws)
- The storage quota is exceeded, or the browser blocks writes (private mode, restricted iframe)
- An async `storage.setItem()` rejects

## Related

- [Custom Serialization](../cookbook/cache-persistence.md#Custom-Serialization)
- [PINIA_COLADA_CACHE_PERSISTER_R0002](./pinia_colada_cache_persister_r0002.md)
