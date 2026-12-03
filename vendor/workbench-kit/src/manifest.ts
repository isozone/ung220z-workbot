/**
 * `dsh.workbench` package-manifest contract: the single declaration a
 * workbench-card bundle carries for its YijuFang alignment, infrastructure
 * identifiers, and store-page metadata. Host plugins, the scaffold, and the
 * publish tooling all read this one shape.
 * @module @deepseek-ai/dsh-workbench-kit/manifest
 */

import { z } from 'zod'

/** Access enforcement selected by the manifest. */
export const workbenchEntitlementModeSchema = z.enum(['yijufang', 'open'])
export type WorkbenchEntitlementMode = z.infer<typeof workbenchEntitlementModeSchema>

/** Store-page metadata for the card; the plugin-market index may mirror it. */
export const workbenchCardDisplaySchema = z.object({
  /** Card title on the Workbenches page and market listings. */
  title: z.string().min(1),
  /** One-line card description. */
  description: z.string(),
  /** Icon reference; interpretation is left to the rendering surface. */
  icon: z.string().optional(),
  /** Free-form grouping label for market filters. */
  category: z.string().optional(),
})
export type WorkbenchCardDisplay = z.infer<typeof workbenchCardDisplaySchema>

/** Optional overrides for the identifiers the conventions below derive. */
export const workbenchInfraOverrideSchema = z.object({
  /** Storage backend registry id; default `workbench-<key>`. */
  backendId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
  /** Database file name used when the bundle passes a directory; default `<key>.db`. */
  databaseFile: z.string().min(1).optional(),
  /** `storage-domain` route key; default `workbench_<key with underscores>`. */
  storageDomain: z.string().regex(/^[a-z0-9][a-z0-9_]*$/).optional(),
  /** Typert Remote namespace; default `<Key>Workbench`. */
  remoteNamespace: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/).optional(),
  /** Context service key of the business service; default `<Key>Workbench`. */
  serviceKey: z.string().min(1).optional(),
  /** Context service key of the entitlement instance; default `<Key>WorkbenchEntitlement`. */
  entitlementKey: z.string().min(1).optional(),
})
export type WorkbenchInfraOverride = z.infer<typeof workbenchInfraOverrideSchema>

/**
 * The `dsh.workbench` block of a bundle package's `package.json`.
 * `key` doubles as the catalog `workbench_key` for `yijufang` mode and as
 * the identity every derived identifier stems from.
 */
export const workbenchCardManifestSchema = z.object({
  /** Workbench key: lowercase kebab-case, unique across installed cards. */
  key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  /**
   * `yijufang` gates every operation through the platform catalog and
   * requires the modules to be listed market-side; `open` mounts the
   * self-contained entitlement and needs no catalog registration.
   */
  entitlement: workbenchEntitlementModeSchema.default('yijufang'),
  /** Sellable module keys; `open` mode reports them all unlocked. */
  modules: z.array(z.string().min(1)).default([]),
  /** Optional store-page metadata. */
  display: workbenchCardDisplaySchema.optional(),
  /** Publisher identifier for third-party cards; informational. */
  publisher: z.string().min(1).optional(),
  /** Explicit identifier overrides; conventions apply when absent. */
  infra: workbenchInfraOverrideSchema.optional(),
})
export type WorkbenchCardManifest = z.infer<typeof workbenchCardManifestSchema>

/**
 * Read the `dsh.workbench` block from a package manifest object.
 * @param pkg - parsed `package.json` content.
 * @returns the validated manifest, or undefined when the package declares none.
 * @throws when a `dsh.workbench` block exists but fails validation.
 */
export function readWorkbenchManifest(pkg: unknown): WorkbenchCardManifest | undefined {
  if (typeof pkg !== 'object' || pkg === null) return undefined
  const dsh = (pkg as { readonly dsh?: unknown }).dsh
  if (typeof dsh !== 'object' || dsh === null) return undefined
  const workbench = (dsh as { readonly workbench?: unknown }).workbench
  if (workbench === undefined) return undefined
  const parsed = workbenchCardManifestSchema.safeParse(workbench)
  if (!parsed.success) {
    throw new Error(`invalid dsh.workbench manifest: ${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

/** Concrete identifiers one workbench card derives from its manifest. */
export interface ResolvedWorkbenchInfra {
  /** Storage backend registry id, e.g. `workbench-my-card`. */
  readonly backendId: string
  /** Database file name, e.g. `my-card.db`. */
  readonly databaseFile: string
  /** `storage-domain` route key, e.g. `workbench_my_card`. */
  readonly storageDomain: string
  /** Typert Remote namespace, e.g. `myCardWorkbench`. */
  readonly remoteNamespace: string
  /** Context service key of the business service, e.g. `myCardWorkbench`. */
  readonly serviceKey: string
  /** Context service key of the entitlement instance. */
  readonly entitlementKey: string
}

/** Kebab-case workbench key to its lowerCamel stem, e.g. `my-card` → `myCard`. */
function camelStem(key: string): string {
  const pascal = key.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')
  return pascal.charAt(0).toLowerCase() + pascal.slice(1)
}

/**
 * Resolve the concrete infrastructure identifiers for one manifest,
 * applying `infra` overrides over the naming conventions.
 * @param manifest - validated `dsh.workbench` manifest.
 * @returns the identifiers the card's packages and patch layer must use.
 */
export function resolveWorkbenchInfra(manifest: WorkbenchCardManifest): ResolvedWorkbenchInfra {
  const stem = camelStem(manifest.key)
  const infra = manifest.infra ?? {}
  return {
    backendId: infra.backendId ?? `workbench-${manifest.key}`,
    databaseFile: infra.databaseFile ?? `${manifest.key}.db`,
    storageDomain: infra.storageDomain ?? `workbench_${manifest.key.replaceAll('-', '_')}`,
    remoteNamespace: infra.remoteNamespace ?? `${stem}Workbench`,
    serviceKey: infra.serviceKey ?? `${stem}Workbench`,
    entitlementKey: infra.entitlementKey ?? `${stem}WorkbenchEntitlement`,
  }
}
