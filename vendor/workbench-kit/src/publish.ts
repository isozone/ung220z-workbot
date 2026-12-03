/**
 * YijuFang catalog publishing for `yijufang`-mode workbench cards: upserts the
 * card's `workbench_key` row and every declared `module_key` through the
 * market admin API so a published card is never "未上架". Billing fields on
 * existing module rows are preserved; they are backend-owned merchandising
 * data, not manifest data.
 * @module @deepseek-ai/dsh-workbench-kit/publish
 */

import { DEFAULT_YIJUFANG_API_BASE } from '@deepseek-ai/dsh-workbench-entitlement'
import type { WorkbenchCardManifest } from './manifest.ts'

/** Billing fields applied only when publish creates a missing module row. */
export interface WorkbenchPublishBilling {
  /** Defaults to `free`. */
  readonly billingType?: 'free' | 'once' | 'monthly' | undefined
  /** Price in fen; defaults to 0. */
  readonly priceFen?: number | undefined
  /** Monthly validity in days; defaults to the backend's 30. */
  readonly periodDays?: number | undefined
  /** Identity gate: '' none, 'guest', or 'merchant'; defaults to ''. */
  readonly requiredRole?: string | undefined
}

export interface PublishWorkbenchCardOptions {
  /** YijuFang API origin; defaults to {@link DEFAULT_YIJUFANG_API_BASE}. */
  readonly apiBase?: string | undefined
  /** Admin user access token sent as `Authorization: Bearer`. */
  readonly token: string
  /** Billing fields for module rows the catalog does not have yet. */
  readonly billing?: WorkbenchPublishBilling | undefined
  /** Compute the plan without issuing requests. */
  readonly dryRun?: boolean | undefined
  /** fetch override for tests. */
  readonly fetch?: typeof fetch | undefined
}

export type WorkbenchPublishAction = 'created' | 'updated' | 'unchanged' | 'skipped'

export interface WorkbenchPublishRowReport {
  readonly key: string
  readonly action: WorkbenchPublishAction
  readonly id?: number | undefined
}

export interface WorkbenchPublishReport {
  readonly workbench: WorkbenchPublishRowReport
  readonly modules: readonly WorkbenchPublishRowReport[]
}

interface AdminEnvelope {
  readonly success?: boolean
  readonly message?: string
  readonly data?: unknown
}

interface RemoteWorkbench {
  readonly id: number
  readonly workbench_key: string
  readonly name: string
  readonly description: string
  readonly icon: string
  readonly sort_order: number
  readonly status: number
}

interface RemoteModule {
  readonly id: number
  readonly workbench_key: string
  readonly module_key: string
  readonly name: string
  readonly description: string
  readonly billing_type: string
  readonly price_fen: number
  readonly period_days: number
  readonly package_marker: string
  readonly required_role: string
  readonly sort_order: number
  readonly status: number
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('YijuFang admin API returned a malformed response')
  }
  return value as Record<string, unknown>
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function isRemoteWorkbench(row: unknown): row is RemoteWorkbench {
  const record = asRecord(row)
  return typeof record.id === 'number'
    && typeof record.workbench_key === 'string'
    && typeof record.name === 'string'
    && typeof record.description === 'string'
}

function isRemoteModule(row: unknown): row is RemoteModule {
  const record = asRecord(row)
  return typeof record.id === 'number'
    && typeof record.workbench_key === 'string'
    && typeof record.module_key === 'string'
    && typeof record.name === 'string'
}

function asRows<T>(value: unknown, guard: (row: unknown) => row is T, label: string): T[] {
  const rows: T[] = []
  for (const row of asArray(value)) {
    if (!guard(row)) throw new Error(`YijuFang admin API returned a malformed ${label} row`)
    rows.push(row)
  }
  return rows
}

async function adminRequest(
  fetchImpl: typeof fetch,
  apiBase: string,
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const response = await fetchImpl(`${apiBase}${path}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
  })
  const envelope = asRecord(await response.json()) as AdminEnvelope
  if (!response.ok || envelope.success !== true) {
    throw new Error(`YijuFang admin ${method} ${path} failed: ${envelope.message ?? `HTTP ${response.status}`}`)
  }
  return envelope.data
}

function findByKey<T extends { id: number }>(rows: readonly T[], key: string, read: (row: T) => string): T | undefined {
  return rows.find(row => read(row) === key)
}

/**
 * Upsert the manifest's workbench and module rows in the YijuFang catalog.
 * The workbench row syncs `display.title`/`display.description`; module rows
 * are only created when absent — existing billing, pricing, role, marker,
 * sort, and status fields are never overwritten.
 * @param manifest - validated `dsh.workbench` manifest; must be `yijufang` mode.
 * @param options - API origin, admin token, create-time billing defaults, dry-run.
 * @returns per-row actions taken (or planned under `dryRun`).
 * @throws when the manifest is `open` mode or the admin API rejects a request.
 */
export async function publishWorkbenchCard(
  manifest: WorkbenchCardManifest,
  options: PublishWorkbenchCardOptions,
): Promise<WorkbenchPublishReport> {
  if (manifest.entitlement !== 'yijufang') {
    throw new Error(`workbench "${manifest.key}" uses open entitlement; nothing to publish to YijuFang`)
  }
  const apiBase = (options.apiBase ?? DEFAULT_YIJUFANG_API_BASE).replace(/\/+$/, '')
  const fetchImpl = options.fetch ?? fetch
  const dryRun = options.dryRun === true
  const display = manifest.display

  const workbenches = asRows(await adminRequest(fetchImpl, apiBase, options.token, 'GET', '/api/market/admin/workbench/workbenches'), isRemoteWorkbench, 'workbench')
  const existingWorkbench = findByKey(workbenches, manifest.key, row => row.workbench_key)
  const workbenchName = display?.title ?? manifest.key
  const workbenchDescription = display?.description ?? ''
  let workbenchReport: WorkbenchPublishRowReport
  if (existingWorkbench === undefined) {
    if (!dryRun) {
      await adminRequest(fetchImpl, apiBase, options.token, 'POST', '/api/market/admin/workbench/workbenches', {
        workbench_key: manifest.key,
        name: workbenchName,
        description: workbenchDescription,
        icon: '',
        sort_order: 0,
        status: 1,
      })
    }
    workbenchReport = { key: manifest.key, action: 'created' }
  } else if (existingWorkbench.name === workbenchName && existingWorkbench.description === workbenchDescription) {
    workbenchReport = { key: manifest.key, action: 'unchanged', id: existingWorkbench.id }
  } else {
    if (!dryRun) {
      await adminRequest(fetchImpl, apiBase, options.token, 'PUT', `/api/market/admin/workbench/workbenches/${existingWorkbench.id}`, {
        workbench_key: manifest.key,
        name: workbenchName,
        description: workbenchDescription,
        icon: existingWorkbench.icon,
        sort_order: existingWorkbench.sort_order,
        status: existingWorkbench.status,
      })
    }
    workbenchReport = { key: manifest.key, action: 'updated', id: existingWorkbench.id }
  }

  const moduleReports: WorkbenchPublishRowReport[] = []
  if (manifest.modules.length > 0) {
    const query = `workbench_key=${encodeURIComponent(manifest.key)}&status=-1`
    const modules = asRows(await adminRequest(fetchImpl, apiBase, options.token, 'GET', `/api/market/admin/workbench/modules?${query}`), isRemoteModule, 'module')
    const billing = options.billing ?? {}
    for (const moduleKey of manifest.modules) {
      const existing = findByKey(modules, moduleKey, row => row.module_key)
      if (existing !== undefined) {
        moduleReports.push({ key: moduleKey, action: 'unchanged', id: existing.id })
        continue
      }
      if (!dryRun) {
        await adminRequest(fetchImpl, apiBase, options.token, 'POST', '/api/market/admin/workbench/modules', {
          workbench_key: manifest.key,
          module_key: moduleKey,
          name: moduleKey,
          description: workbenchDescription,
          billing_type: billing.billingType ?? 'free',
          price_fen: billing.priceFen ?? 0,
          period_days: billing.periodDays ?? 30,
          package_marker: '',
          required_role: billing.requiredRole ?? '',
          sort_order: 0,
          status: 1,
        })
      }
      moduleReports.push({ key: moduleKey, action: 'created' })
    }
  }
  return { workbench: workbenchReport, modules: moduleReports }
}
