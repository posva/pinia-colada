# PINIA_COLADA_CACHE_PERSISTER_R0002: the onStringifyError handler threw

- Level: error (dev only)

## What happened

The `onStringifyError` handler passed to the cache persister threw while handling a persistence failure. In development, the plugin catches that error and reports this diagnostic so the original failure is not silently lost. **In production the handler error is not caught** and stops any further persistence.

## How to fix it

Make the handler non-throwing and keep the original error for reporting:

```ts
PiniaColadaCachePersister({
  onStringifyError(error) {
    try {
      reportError(error)
    } catch {
      // never let the reporter break cache persistence
    }
  },
})
```

The handler is called synchronously and its return value is ignored. If it starts async work, attach a `.catch()` to the returned promise: the plugin does not track it.

## Common causes

- The handler rethrows the error to surface it
- A logging or toast helper throws (e.g. because storage or the DOM is unavailable)
- The handler assumes `error` is an `Error` and accesses a property of another thrown value

## Related

- [PINIA_COLADA_CACHE_PERSISTER_R0001](./pinia_colada_cache_persister_r0001.md)
