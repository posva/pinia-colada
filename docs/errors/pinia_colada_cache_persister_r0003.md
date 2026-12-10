# PINIA_COLADA_CACHE_PERSISTER_R0003: failed to parse the persisted cache

- Level: error (dev only)

## What happened

The persisted cache could not be restored. `parse()` threw because the stored value is not valid for the current codec, or `storage.getItem()` threw or rejected. No `onParseError` handler was configured, so the error is reported and the app starts with an empty cache.

The stored value is not removed: if nothing overwrites it, the same error is reported on every page load. In production, there is no diagnostic: the error is passed to `console.error` unless you provide `onParseError`.

## How to fix it

Pass a `parse` that matches the `stringify` used to write the cache:

```ts
import { parse, stringify } from 'devalue'
import { PiniaColadaCachePersister } from '@pinia/colada-plugin-cache-persister'

PiniaColadaCachePersister({
  stringify,
  parse,
})
```

If you changed codecs, clear the previously stored value once:

```ts
localStorage.removeItem('pinia-colada-cache') // or the custom `key`
```

Or handle the failure yourself with `onParseError`, for example to clear the invalid entry:

```ts
PiniaColadaCachePersister({
  onParseError(error) {
    console.warn('Discarding the persisted query cache', error)
    localStorage.removeItem('pinia-colada-cache')
  },
})
```

## Common causes

- `stringify` and `parse` are not counterparts (e.g. a codec was changed without clearing storage)
- The value under the storage key was written by a different version of the app
- Storage was edited manually, truncated, or returns unexpected content
- `storage.getItem()` rejects for an async storage backend

## Related

- [Custom Serialization](../cookbook/cache-persistence.md#Custom-Serialization)
- [PINIA_COLADA_CACHE_PERSISTER_R0004](./pinia_colada_cache_persister_r0004.md)
