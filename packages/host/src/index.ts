/**
 * 光猫工作台 workbench, Host half: ONT device registry, the vendored Python
 * extraction pipeline, and the credential vault. Credential plaintext never
 * crosses the Remote boundary except through the gated reveal path; every
 * other surface sees opaque `cred:` references and masked metadata.
 * @module @isozone/dsh-workbench-ung220z
 */

import { randomUUID } from 'node:crypto'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { JournalMode } from '@deepseek-ai/dsh-storage-sqlite'
import { type Domain, type DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import {
  mountWorkbenchBackend, mountWorkbenchEntitlement, resolveWorkbenchDatabasePath,
} from '@deepseek-ai/dsh-workbench-kit'
import {
  ung220zDomainSpec, deviceInput, deviceRecord, extractionRecord, credentialRecord,
  type Ung220zDeviceId, type Ung220zDeviceInput, type Ung220zDeviceRecord,
  type Ung220zExtractionId, type Ung220zExtractionRecord, type Ung220zExtractionStatus,
  type Ung220zCredentialRef, type Ung220zCredentialRecord, type Ung220zCredentialKind,
} from './spec.ts'
import { registerUng220zTools } from './tools.ts'

export * from './entitlement.ts'
export { registerUng220zTools } from './tools.ts'
export {
  ung220zDomainSpec, deviceInput, deviceRecord, extractionRecord, credentialRecord,
  type Ung220zDeviceInput, type Ung220zDeviceRecord,
  type Ung220zExtractionRecord, type Ung220zExtractionStatus,
  type Ung220zCredentialRecord, type Ung220zCredentialKind,
} from './spec.ts'
export type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
} from '@deepseek-ai/dsh-workbench-kit'

/**
 * Brand a device id selected from the catalog.
 * @param id - Stored identity.
 * @returns Branded id.
 */
export function Ung220zDeviceId(id: string): Ung220zDeviceId { return brandString<Ung220zDeviceId>(id) }

/**
 * Brand an extraction id selected from the catalog.
 * @param id - Stored identity.
 * @returns Branded id.
 */
export function Ung220zExtractionId(id: string): Ung220zExtractionId { return brandString<Ung220zExtractionId>(id) }

/**
 * Brand a credential reference selected from the catalog. This opaque id is
 * the only credential-shaped value that may cross the Remote boundary.
 * @param id - Stored identity.
 * @returns Branded ref.
 */
export function Ung220zCredentialRef(id: string): Ung220zCredentialRef { return brandString<Ung220zCredentialRef>(id) }

/** One credential as every non-reveal surface sees it. */
export interface Ung220zCredentialView {
  /** Opaque reference; pass it back to `revealCredential` or agent tools. */
  readonly ref: Ung220zCredentialRef
  readonly kind: Ung220zCredentialKind
  /** Masked username (`u***`); never the password. */
  readonly username: string
  readonly ssid: string
  readonly placeholder: boolean
  readonly createdAt: string
}

/** One extraction run plus its credential references. */
export interface Ung220zExtractionView extends Ung220zExtractionRecord {
  readonly id: Ung220zExtractionId
  readonly deviceName: string
  readonly credentials: readonly Ung220zCredentialView[]
}

/** Device as the Remote surface carries it: no password. */
export interface Ung220zDeviceView extends Omit<Ung220zDeviceRecord, 'password'> {
  readonly id: Ung220zDeviceId
  readonly hasPassword: boolean
}

/** Structured result emitted by `ung220z.py --json` on stdout. */
interface ToolJsonResult {
  readonly ok?: boolean
  readonly family?: string | null
  readonly detail?: string | null
  readonly target?: string | null
  readonly credentials?: readonly {
    readonly kind?: string
    readonly username?: string
    readonly password?: string
    readonly ssid?: string
    readonly vendor?: string | null
    readonly entry?: string | null
    readonly placeholder?: boolean
  }[]
  readonly wifi?: readonly { readonly ssid?: string; readonly psk?: string; readonly placeholder?: boolean }[]
  readonly error?: string | null
}

/** Plugin configuration. */
export interface Config {
  /**
   * Absolute path of this workbench's SQLite database file. Required: the
   * composing bundle owns the deployment-specific location.
   */
  readonly path: string
  /** Optional parent directory override for the created database file. */
  readonly directory?: string
  /** SQLite journal mode; omission selects the backend's normal WAL mode. */
  readonly journalMode?: JournalMode
  /** YijuFang market API origin; ignored in `open` mode. */
  readonly apiBase?: string
  /** Catalog `workbench_key`; defaults to the manifest key. */
  readonly workbenchKey?: string
  /** Directory containing the vendored ung220z-tool Python sources. */
  readonly toolDir?: string
  /** Python interpreter override; defaults to PATH lookup. */
  readonly python?: string
  /** Per-extraction wall-clock timeout in milliseconds. */
  readonly extractTimeoutMs?: number
}

/** Default database file name inside the configured directory. */
export const DATABASE_FILE = 'ung220z.db'

export const inject = ['storage']

/** Kinds the vendored tool may emit that the domain schema does not list. */
const KNOWN_KINDS = new Set<Ung220zCredentialKind>([
  'admin', 'web_admin', 'web_user', 'account', 'telnet', 'pppoe', 'root', 'wifi',
])

function checked<T>(parsed: { success: true; data: T } | { success: false; error: Error }): T {
  if (parsed.success) return parsed.data
  throw new Error(`Invalid ung220z record: ${parsed.error.message}`)
}

/** Mask a username for non-reveal surfaces. */
function maskUsername(username: string): string {
  if (username.length <= 1) return '*'.repeat(Math.max(username.length, 1))
  return `${username.slice(0, 1)}${'*'.repeat(Math.min(username.length - 1, 6))}`
}

/** Resolve the vendored tool directory: config, env, then package assets. */
function resolveToolDir(configured?: string): string {
  if (configured !== undefined && configured !== '') return configured
  const env = process.env.UNG220Z_TOOL_DIR
  if (env !== undefined && env !== '') return env
  // lib/index.js → ../assets ; src/index.ts → ../assets (dev via tsx)
  return fileURLToPath(new URL('../assets/ung220z-tool', import.meta.url))
}

/** Candidate Python interpreters, in order. */
function pythonCandidates(configured?: string): string[] {
  if (configured !== undefined && configured !== '') return [configured]
  const env = process.env.UNG220Z_PYTHON
  if (env !== undefined && env !== '') return [env]
  return process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']
}

/** Pick the first interpreter that answers `--version`. */
function resolvePython(candidates: readonly string[]): string | undefined {
  for (const candidate of candidates) {
    const probeArgs = candidate === 'py' ? ['-3', '--version'] : ['--version']
    const probe = spawnSync(candidate, probeArgs, { stdio: 'ignore', timeout: 10_000 })
    if (probe.status === 0) return candidate
  }
  return undefined
}

/** Device registry + extraction runner + credential vault. */
export class Ung220zWorkbenchService {
  private domain: Promise<Domain<typeof ung220zDomainSpec>> | undefined
  private readonly running = new Map<Ung220zExtractionId, ChildProcess>()
  private readonly toolDir: string
  private readonly python: string | undefined
  private readonly extractTimeoutMs: number

  /**
   * @param ctx - Host context; the storage-domain facility is resolved lazily
   * because this plugin also provides the backend that facility routes to.
   * @param databasePath - absolute path of this workbench's database file.
   * @param options - tool pipeline configuration.
   */
  constructor(
    private readonly ctx: Context,
    private readonly databasePath: string,
    options: { toolDir?: string; python?: string; extractTimeoutMs?: number } = {},
  ) {
    this.toolDir = resolveToolDir(options.toolDir)
    this.python = resolvePython(pythonCandidates(options.python))
    this.extractTimeoutMs = options.extractTimeoutMs ?? 180_000
    ctx.effect(() => async () => {
      for (const child of this.running.values()) child.kill()
      this.running.clear()
      if (this.domain !== undefined) await (await this.domain).close()
    })
  }

  /** Directory that backs the dedicated Workspace registration. */
  workspaceDir(): string {
    return dirname(this.databasePath)
  }

  private facility(): DomainFacility {
    const facility = this.ctx.get('storageDomain')
    if (facility === undefined) {
      throw new Error('ung220zWorkbench requires the storage-domain facility')
    }
    // Route workbench_ung220z → workbench-ung220z lazily at first open. The
    // bundle patch must not restate the storage-domain route map (a patch
    // replaces the whole config and would reroute every other workbench);
    // DomainFacility reads `config.routes` live on each open().
    const config = (facility as unknown as {
      config: { routes: Record<string, string> }
    }).config
    config.routes['workbench_ung220z'] = 'workbench-ung220z'
    return facility
  }

  protected async handle(): Promise<Domain<typeof ung220zDomainSpec>> {
    this.domain ??= this.facility().open(ung220zDomainSpec)
    return await this.domain
  }

  private async devices() {
    return (await this.handle()).table('devices')
  }

  private async extractions() {
    return (await this.handle()).table('extractions')
  }

  private async credentials() {
    return (await this.handle()).table('credentials')
  }

  // ── devices ──────────────────────────────────────────────────────────

  /** List registered devices, newest first; passwords are never returned. */
  async listDevices(): Promise<Ung220zDeviceView[]> {
    const table = await this.devices()
    return [...table.entries()]
      .map(([id, record]) => {
        const { password, ...rest } = record
        return { id, ...rest, hasPassword: password !== '' }
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  /** Register one device. */
  async addDevice(input: Ung220zDeviceInput): Promise<Ung220zDeviceView> {
    const table = await this.devices()
    const id = Ung220zDeviceId(randomUUID())
    const now = new Date().toISOString()
    const stored = checked(deviceRecord.safeParse({ ...checked(deviceInput.safeParse(input)), createdAt: now, updatedAt: now }))
    await table.put(id, stored)
    const { password, ...rest } = stored
    return { id, ...rest, hasPassword: password !== '' }
  }

  /** Update one device; omitted password keeps the stored one. */
  async updateDevice(id: Ung220zDeviceId, input: Partial<Ung220zDeviceInput>): Promise<Ung220zDeviceView | undefined> {
    const table = await this.devices()
    const existing = await table.get(id)
    if (existing === undefined) return undefined
    const merged = { ...existing, ...input, updatedAt: new Date().toISOString() }
    const stored = checked(deviceRecord.safeParse(merged))
    await table.put(id, stored)
    const { password, ...rest } = stored
    return { id, ...rest, hasPassword: password !== '' }
  }

  /** Remove one device and its extraction history references stay orphaned-safe. */
  async removeDevice(id: Ung220zDeviceId): Promise<boolean> {
    return await (await this.devices()).delete(id)
  }

  // ── extractions ──────────────────────────────────────────────────────

  /** Toolchain preflight: python + vendored script presence. */
  toolchainStatus(): { python: string | undefined; toolDir: string; script: string; ready: boolean } {
    const script = join(this.toolDir, 'ung220z.py')
    const ready = this.python !== undefined && existsSync(script)
    return { python: this.python, toolDir: this.toolDir, script, ready }
  }

  /** Start an extraction run for one device; returns the running record. */
  async extract(deviceId: Ung220zDeviceId): Promise<Ung220zExtractionView> {
    const device = await (await this.devices()).get(deviceId)
    if (device === undefined) throw new Error(`unknown device ${deviceId}`)
    const status = this.toolchainStatus()
    if (!status.ready || this.python === undefined) {
      throw new Error(`ung220z toolchain not ready (python=${this.python ?? 'missing'}, script=${status.script})`)
    }
    const extractionId = Ung220zExtractionId(randomUUID())
    const now = new Date().toISOString()
    const record = checked(extractionRecord.safeParse({
      deviceId, ip: device.ip, family: '', status: 'running',
      exitCode: null, error: '', logTail: '', startedAt: now, finishedAt: null,
    }))
    await (await this.extractions()).put(extractionId, record)
    this.spawnRun(extractionId, device, record)
    return this.extractionView(extractionId, record, device.name)
  }

  private spawnRun(
    extractionId: Ung220zExtractionId,
    device: Ung220zDeviceRecord,
    record: Ung220zExtractionRecord,
  ): void {
    const args = [
      join(this.toolDir, 'ung220z.py'),
      '--json', '--no-browser', '--no-release',
      '-i', device.ip,
      '-u', device.username || 'user',
      '-p', device.password,
      '--timeout', '15',
    ]
    if (device.mac !== '') args.push('--mac', device.mac)
    const child = spawn(this.python as string, args, {
      cwd: this.toolDir,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.running.set(extractionId, child)
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), this.extractTimeoutMs)
    child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
    child.on('error', (error) => {
      clearTimeout(timer)
      this.running.delete(extractionId)
      void this.finishRun(extractionId, record, 'failed', null,
        `spawn failed: ${error.message}`, stderr.slice(-7900))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      this.running.delete(extractionId)
      const tail = stderr.slice(-7900)
      const line = stdout.trim().split('\n').filter(l => l.trim().startsWith('{')).pop() ?? ''
      let parsed: ToolJsonResult | undefined
      try { parsed = line === '' ? undefined : JSON.parse(line) as ToolJsonResult } catch {
        parsed = undefined
      }
      const failed = code !== 0 || parsed?.ok !== true
      void this.finishRun(extractionId, record,
        failed ? 'failed' : 'succeeded', code,
        failed ? (parsed?.error ?? `exit ${code ?? 'unknown'}`) : '', tail, parsed)
    })
  }

  private async finishRun(
    extractionId: Ung220zExtractionId,
    seed: Ung220zExtractionRecord,
    status: Ung220zExtractionStatus,
    exitCode: number | null,
    error: string,
    logTail: string,
    result?: ToolJsonResult,
  ): Promise<void> {
    const now = new Date().toISOString()
    const stored = checked(extractionRecord.safeParse({
      ...seed,
      status,
      exitCode,
      error: error.slice(0, 2000),
      logTail,
      family: result?.family ?? seed.family,
      finishedAt: now,
    }))
    await (await this.extractions()).put(extractionId, stored)
    if (status === 'succeeded' && result !== undefined) {
      const credTable = await this.credentials()
      const push = async (kind: string, username: string, password: string, extra: {
        ssid?: string | undefined; placeholder?: boolean | undefined
      }): Promise<void> => {
        const resolved = KNOWN_KINDS.has(kind as Ung220zCredentialKind)
          ? kind as Ung220zCredentialKind : 'account'
        const credId = Ung220zCredentialRef(randomUUID())
        await credTable.put(credId, checked(credentialRecord.safeParse({
          extractionId, deviceId: seed.deviceId,
          kind: resolved, username, password,
          ssid: extra.ssid ?? '', placeholder: extra.placeholder ?? false,
          createdAt: now,
        })))
      }
      for (const cred of result.credentials ?? []) {
        await push(cred.kind ?? 'account', cred.username ?? '', cred.password ?? '', {
          ssid: cred.ssid, placeholder: cred.placeholder,
        })
      }
      for (const wifi of result.wifi ?? []) {
        if (wifi.ssid === undefined || wifi.psk === undefined) continue
        await push('wifi', wifi.ssid, wifi.psk, { ssid: wifi.ssid, placeholder: wifi.placeholder ?? false })
      }
    }
  }

  /** Project one stored run into its Remote view with masked credential refs. */
  private async extractionView(
    id: Ung220zExtractionId,
    record: Ung220zExtractionRecord,
    deviceNameFallback: string,
  ): Promise<Ung220zExtractionView> {
    const [devTable, credTable] = await Promise.all([this.devices(), this.credentials()])
    const device = await devTable.get(Ung220zDeviceId(record.deviceId))
    const credentials: Ung220zCredentialView[] = []
    for (const [ref, cred] of credTable.entries()) {
      if (cred.extractionId !== id) continue
      credentials.push({
        ref, kind: cred.kind, username: maskUsername(cred.username),
        ssid: cred.ssid, placeholder: cred.placeholder, createdAt: cred.createdAt,
      })
    }
    return {
      id, ...record,
      deviceName: device?.name ?? deviceNameFallback,
      credentials,
    }
  }

  /** List extraction runs, newest first. */
  async listExtractions(limit: number = 50): Promise<Ung220zExtractionView[]> {
    const [extTable, devTable, credTable] = await Promise.all([
      this.extractions(), this.devices(), this.credentials(),
    ])
    const devices = new Map<string, string>([...devTable.entries()].map(([id, d]) => [id, d.name]))
    const credsByExtraction = new Map<string, Ung220zCredentialView[]>()
    for (const [ref, cred] of credTable.entries()) {
      const list = credsByExtraction.get(cred.extractionId) ?? []
      list.push({
        ref, kind: cred.kind, username: maskUsername(cred.username),
        ssid: cred.ssid, placeholder: cred.placeholder, createdAt: cred.createdAt,
      })
      credsByExtraction.set(cred.extractionId, list)
    }
    return [...extTable.entries()]
      .map(([id, record]) => ({
        id, ...record,
        deviceName: devices.get(record.deviceId) ?? record.ip,
        credentials: credsByExtraction.get(id) ?? [],
      }))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, limit)
  }

  /** One extraction with masked credential refs. */
  async getExtraction(id: Ung220zExtractionId): Promise<Ung220zExtractionView | undefined> {
    const found = (await this.listExtractions(500)).find(entry => entry.id === id)
    return found
  }

  /**
   * Reveal one credential's plaintext. This is the ONLY path that returns
   * real secret material; the controller gates it behind entitlement and
   * the UI exposes it solely through the explicit 查看凭据 action.
   */
  async revealCredential(ref: Ung220zCredentialRef): Promise<
    { username: string; password: string; kind: Ung220zCredentialKind; ssid: string } | undefined
  > {
    const cred = await (await this.credentials()).get(ref)
    if (cred === undefined) return undefined
    return { username: cred.username, password: cred.password, kind: cred.kind, ssid: cred.ssid }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 光猫工作台 workbench business API. */
    ung220zWorkbench: Ung220zWorkbenchService
  }
}

/**
 * Mount the Host service, its SQLite backend, and the entitlement instance
 * selected by the manifest mode.
 * @param ctx - Host context.
 * @param config - SQLite settings, catalog overrides, and tool pipeline options.
 */
export function apply(ctx: Context, config: Config): void {
  const databasePath = resolveWorkbenchDatabasePath({
    path: config.path,
    databaseFile: DATABASE_FILE,
    ...(config.directory === undefined ? {} : { directory: config.directory }),
  })
  mountWorkbenchBackend(ctx, {
    backendId: 'workbench-ung220z',
    databaseFile: DATABASE_FILE,
    path: config.path,
    ...(config.directory === undefined ? {} : { directory: config.directory }),
    ...(config.journalMode === undefined ? {} : { journalMode: config.journalMode }),
  })
  const service = new Ung220zWorkbenchService(ctx, databasePath, {
    ...(config.toolDir === undefined ? {} : { toolDir: config.toolDir }),
    ...(config.python === undefined ? {} : { python: config.python }),
    ...(config.extractTimeoutMs === undefined ? {} : { extractTimeoutMs: config.extractTimeoutMs }),
  })
  ctx.provide('ung220zWorkbench', service)
  // Agent tools mount on the tools registry when an agent preset provides it;
  // each tool re-authorizes through the entitlement before touching data.
  ctx.inject(['tools'], (toolCtx) => { registerUng220zTools(toolCtx) })
  mountWorkbenchEntitlement(ctx, {
    serviceKey: 'ung220zWorkbenchEntitlement',
    workbenchKey: config.workbenchKey ?? 'ung220z',
    mode: 'yijufang',
    moduleKeys: ['ung220z.core'],
    ...(config.apiBase === undefined ? {} : { apiBase: config.apiBase }),
  })
}
