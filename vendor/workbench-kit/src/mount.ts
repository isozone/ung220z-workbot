/**
 * Host mounting helpers shared by every workbench card: the dedicated
 * SQLite backend registration and the entitlement instance provision that
 * each `apply` tail repeats. Business services and Remote controllers stay
 * card-owned; these helpers only own the cross-cutting mechanics.
 * @module @deepseek-ai/dsh-workbench-kit/mount
 */

import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { SqliteStorageBackend, type JournalMode } from '@deepseek-ai/dsh-storage-sqlite'
import { storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import { WorkbenchEntitlement, DEFAULT_YIJUFANG_API_BASE } from '@deepseek-ai/dsh-workbench-entitlement'
import { OpenWorkbenchEntitlement } from './open-entitlement.ts'
import type { WorkbenchEntitlementMode } from './manifest.ts'

export type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
} from '@deepseek-ai/dsh-workbench-entitlement'

/** Options for {@link mountWorkbenchBackend}. */
export interface WorkbenchBackendOptions {
  /** Storage backend registry id, e.g. `workbench-my-card`. */
  readonly backendId: string
  /** Database file name joined under `directory`; ignored when `path` is absolute and `directory` absent. */
  readonly databaseFile: string
  /**
   * Absolute database path, or the value joined with `directory` and
   * `databaseFile` when `directory` is set. The composing bundle normally
   * passes the full `path`.
   */
  readonly path: string
  /** Optional parent directory override for the database file. */
  readonly directory?: string
  /** SQLite journal mode; omission selects `wal`. */
  readonly journalMode?: JournalMode
}

/**
 * Resolve the database file path from raw mount options: the composed
 * bundle passes the full `path`; directory-scoped callers get
 * `directory/databaseFile`.
 * @param options - path/directory/databaseFile triple.
 * @returns the absolute path of the database file.
 */
export function resolveWorkbenchDatabasePath(options: {
  readonly path: string
  readonly directory?: string
  readonly databaseFile: string
}): string {
  if (options.directory === undefined) return options.path
  return join(options.directory, options.databaseFile)
}

/**
 * Register this workbench's dedicated `storage-sqlite` backend and provide
 * its lifecycle service key, with close-on-dispose cleanup.
 * @param ctx - Host context.
 * @param options - backend identity and database location.
 * @returns the registered backend for the caller's domain facility use.
 */
export function mountWorkbenchBackend(ctx: Context, options: WorkbenchBackendOptions): SqliteStorageBackend {
  const path = resolveWorkbenchDatabasePath(options)
  const backend = new SqliteStorageBackend({ path, journalMode: options.journalMode ?? 'wal' })
  ctx.effect(() => {
    const dispose = ctx.storage.backend.register(options.backendId, backend)
    return async () => {
      dispose()
      await backend.close()
    }
  }, `${options.backendId}: close backend`)
  ctx.provide(storageBackendServiceKey(options.backendId), backend)
  return backend
}

/** Options for {@link mountWorkbenchEntitlement}. */
export interface WorkbenchEntitlementOptions {
  /** Context service key the instance is provided under. */
  readonly serviceKey: string
  /** Catalog `workbench_key` this instance governs. */
  readonly workbenchKey: string
  /** Module keys reported unlocked in `open` mode; ignored in `yijufang` mode. */
  readonly moduleKeys?: readonly string[]
  /** YijuFang API origin; ignored in `open` mode. Defaults to production. */
  readonly apiBase?: string
  /** `yijufang` (default) enforces the platform catalog; `open` grants all. */
  readonly mode?: WorkbenchEntitlementMode
  /** Base module administrators may use for unlisted submodules. */
  readonly adminBaseModule?: string
}

/** The entitlement surface controllers and Remote methods consume. */
export type WorkbenchEntitlementService = Pick<WorkbenchEntitlement,
  'status' | 'assertAccess' | 'purchase' | 'payStatus'>

/**
 * Provide the entitlement instance for one workbench under `serviceKey`,
 * selecting the catalog-enforcing or open implementation by `mode`.
 * @param ctx - Host context.
 * @param options - service key, workbench key, and mode selection.
 * @returns the provided entitlement service.
 */
export function mountWorkbenchEntitlement(
  ctx: Context,
  options: WorkbenchEntitlementOptions,
): WorkbenchEntitlementService {
  const service: WorkbenchEntitlementService = options.mode === 'open'
    ? new OpenWorkbenchEntitlement(options.workbenchKey, options.moduleKeys ?? [])
    : new WorkbenchEntitlement(
      ctx,
      options.apiBase ?? DEFAULT_YIJUFANG_API_BASE,
      options.workbenchKey,
      options.adminBaseModule,
    )
  ctx.provide(options.serviceKey, service)
  return service
}
