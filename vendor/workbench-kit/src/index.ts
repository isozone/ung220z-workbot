/**
 * Workbench card kit: the shared contract and Host mounting helpers every
 * workbench card builds on — the `dsh.workbench` package manifest, the
 * `open`/`yijufang` entitlement modes, and the dedicated SQLite backend +
 * entitlement provisioning each card's `apply` tail repeats.
 * @module @deepseek-ai/dsh-workbench-kit
 */

export {
  workbenchCardManifestSchema, workbenchCardDisplaySchema, workbenchEntitlementModeSchema,
  workbenchInfraOverrideSchema, readWorkbenchManifest, resolveWorkbenchInfra,
  type WorkbenchCardManifest, type WorkbenchCardDisplay, type WorkbenchEntitlementMode,
  type WorkbenchInfraOverride, type ResolvedWorkbenchInfra,
} from './manifest.ts'
export {
  mountWorkbenchBackend, mountWorkbenchEntitlement, resolveWorkbenchDatabasePath,
  type WorkbenchBackendOptions, type WorkbenchEntitlementOptions, type WorkbenchEntitlementService,
} from './mount.ts'
export { OpenWorkbenchEntitlement } from './open-entitlement.ts'
export {
  publishWorkbenchCard,
  type PublishWorkbenchCardOptions, type WorkbenchPublishBilling,
  type WorkbenchPublishAction, type WorkbenchPublishRowReport, type WorkbenchPublishReport,
} from './publish.ts'
export {
  WorkbenchEntitlement, DEFAULT_YIJUFANG_API_BASE,
} from '@deepseek-ai/dsh-workbench-entitlement'
export type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
} from '@deepseek-ai/dsh-workbench-entitlement'
