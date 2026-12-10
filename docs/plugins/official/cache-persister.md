# Cache persister

`@pinia/colada-plugin-cache-persister` persists the query cache to storage and restores it on startup.

## Install

```bash
npm i @pinia/colada-plugin-cache-persister
```

## Enable

```ts
import { PiniaColada } from '@pinia/colada'
import { PiniaColadaCachePersister } from '@pinia/colada-plugin-cache-persister'

app.use(PiniaColada, {
  plugins: [
    PiniaColadaCachePersister({
      // optional
      key: 'pinia-colada-cache',
      debounce: 1000,
      // storage: localStorage,
      // filter: { key: ['todos'] },
      // stringify: JSON.stringify,
      // parse: JSON.parse,
    }),
  ],
})
```

## Async storage

If your storage is asynchronous (e.g. IndexedDB wrappers), you can wait for the cache to be ready before mounting:

```ts
import { isCacheReady } from '@pinia/colada-plugin-cache-persister'

await isCacheReady()
app.mount('#app')
```

## Error handling

Persistence is best-effort: a failed write or read never breaks the app, but it isn't silent in development. The plugin reports failures with stable diagnostic codes:

- [`PINIA_COLADA_CACHE_PERSISTER_R0001`](../../errors/pinia_colada_cache_persister_r0001.md): writing to storage failed (serialization or `setItem`). The in-memory cache is kept and the plugin retries on the next change.
- [`PINIA_COLADA_CACHE_PERSISTER_R0003`](../../errors/pinia_colada_cache_persister_r0003.md): restoring from storage failed (parse or `getItem`). The app starts with an empty cache.

Provide handlers to replace the default reporting:

```ts
PiniaColadaCachePersister({
  onStringifyError(error) {
    // e.g. report to your error tracker
  },
  onParseError(error) {
    // e.g. clear the invalid stored value
  },
})
```

Handlers must not throw. In development, a throwing handler is reported as [`PINIA_COLADA_CACHE_PERSISTER_R0002`](../../errors/pinia_colada_cache_persister_r0002.md) or [`PINIA_COLADA_CACHE_PERSISTER_R0004`](../../errors/pinia_colada_cache_persister_r0004.md); in production it is not caught and interrupts persistence or cache restoration.

## Configuration

You can only configure the plugin globally, not per query:

- `key: string` (default: `'pinia-colada-cache'`) is the key used in storage
- `storage: Storage` (default: `localStorage`) is the storage to use (must implement `getItem`, `setItem`, and `removeItem`)
- `debounce: number` (default: `1000`) is the debounce delay in milliseconds before writing to storage
- `filter: { key: QueryKey[] }` (default: `undefined`) is an optional filter to only persist certain queries (by key)
- `stringify: (cache) => string` (default: `JSON.stringify`) converts the cache to a string before storing it
- `parse: (stored) => cache` (default: `JSON.parse`) restores the cache from the stored string
- `onStringifyError: (error) => void` (default: report in development, `console.error` in production) is called when persisting fails. It must not throw.
- `onParseError: (error) => void` (default: report in development, `console.error` in production) is called when restoring fails. It must not throw.

Use `stringify`/`parse` with a codec like [devalue](https://github.com/sveltejs/devalue) to persist `Date`, `Map`, or custom classes. See [Custom Serialization](../../cookbook/cache-persistence.md#Custom-Serialization) for examples.

## Notes

- Only successful query results are persisted.
- Garbage collection still applies: if an entry is removed, it will disappear from persisted data too.
- Serialization, deserialization, and storage failures are reported (see [Error handling](#Error-handling)) but never thrown, so persisted data stays best-effort.

## Links

- Source: https://github.com/posva/pinia-colada/tree/main/plugins/cache-persister
