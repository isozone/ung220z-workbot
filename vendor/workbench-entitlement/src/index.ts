/**
 * Shared YijuFang workbench entitlement: catalog fetch, module access
 * enforcement, and purchase flow for any `workbench_key`. The Host reads the
 * signed-in YijuFang session from the `ui-settings-account` settings
 * namespace, calls the market API with the Bearer access token, and caches
 * the catalog briefly. Enforcement lives here so every Remote operation
 * boundary can deny locked modules; the client only renders what the
 * service reports. Each workbench provides its own service instance keyed
 * by `workbenchKey`.
 * @module @deepseek-ai/dsh-workbench-entitlement
 */

import { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-settings'

/** Structural view of the settings service this plugin reads sessions from. */
interface SettingsReader {
  describe(): readonly { readonly ns: string; readonly value: unknown }[]
  /** Optional session cleanup after the gateway rejects the stored token. */
  mutate?(ns: string, ops: readonly { op: 'unset'; path: readonly string[] }[]): Promise<void>
}

/** YijuFang market API base; the composing bundle may override it. */
export const DEFAULT_YIJUFANG_API_BASE = 'https://ai.aius.autos'

/** Settings namespace that owns the YijuFang sign-in session. */
const SESSION_NAMESPACE = 'ui-settings-account'

/** Credential reference holding the `sk-` API key minted at YijuFang sign-in. */
const API_KEY_CREDENTIAL_REF = 'YIJUFANG_API_KEY'
/** Settings namespace owning the YijuFang model-provider profile. */
const LLM_SETTINGS_NS = 'llm-pi-ai'
/** Provider route key inside {@link LLM_SETTINGS_NS}. */
const PROVIDER_ROUTE = 'yijufang'

/** Catalog cache lifetime; entitlement changes propagate within this window. */
const CATALOG_TTL_MS = 30_000

/**
 * Session value reuse window. `settings.describe()` sweeps every configured
 * entry, so gated Remote calls must not pay it per invocation; writes through
 * the settings service emit `settings/document-updated`, which drops the
 * cache, and this TTL bounds staleness for changes that bypass it.
 */
const SESSION_VALUE_TTL_MS = 30_000

/** Bound on waiting for the account settings namespace to become describable during boot. */
const SESSION_READY_TIMEOUT_MS = 5_000

/** Bound on one market API request; a stalled gateway must not pin Remote handlers. */
const MARKET_REQUEST_TIMEOUT_MS = 15_000

/** One sellable module as reported by the YijuFang catalog. */
export interface WorkbenchModuleStatus {
  readonly moduleKey: string
  readonly name: string
  readonly billingType: 'free' | 'once' | 'monthly' | (string & {})
  readonly priceFen: number
  readonly periodDays: number
  readonly unlocked: boolean
  /** Market identity required by the module (''/guest/merchant); absent = none. */
  readonly requiredRole?: string | undefined
  /** Whether the signed-in account satisfies `requiredRole`. */
  readonly roleSatisfied?: boolean | undefined
  readonly expiresAt?: number | undefined
  /** Original module list price when a group override applies. */
  readonly listPriceFen?: number | undefined
  /** Credits granted on purchase for the user's pricing group. */
  readonly bonusCredits?: number | undefined
  /** Pricing group display name, when the user belongs to one. */
  readonly groupName?: string | undefined
}

/** Signed-in session facts resolved from the settings document. */
interface YijuFangSession {
  readonly accessToken: string
  readonly userId: number
}

/** Session facts plus the per-login upload credential for the OSS route. */
export interface YijuFangUploadSession extends YijuFangSession {
  readonly uploadToken: string
}

/** Catalog payload shape returned by `GET /api/market/workbench/catalog`. */
interface CatalogModule {
  module_key?: string
  workbench_key?: string
  name?: string
  billing_type?: string
  price_fen?: number
  period_days?: number
  unlocked?: boolean
  required_role?: string
  role_satisfied?: boolean
  expires_at?: number
  list_price_fen?: number
  bonus_credits?: number
  group_name?: string
}

/** Workbench-level availability row inside the catalog payload. */
interface CatalogWorkbench {
  workbench_key?: string
  name?: string
  description?: string
  icon?: string
  enabled?: boolean
}

interface CatalogResponse {
  is_admin?: boolean
  /** Global kill-switch; absent on older backends means enabled. */
  workbenches_enabled?: boolean
  workbenches?: CatalogWorkbench[]
  modules?: CatalogModule[]
}

/** Map one raw catalog module row to its status view; `undefined` when the row carries no module key. */
function toModuleStatus(m: CatalogModule): WorkbenchModuleStatus | undefined {
  if (m.module_key === undefined) return undefined
  const moduleKey = m.module_key
  return {
    moduleKey,
    name: typeof m.name === 'string' ? m.name : moduleKey,
    billingType: typeof m.billing_type === 'string' ? m.billing_type : 'free',
    priceFen: typeof m.price_fen === 'number' ? m.price_fen : 0,
    periodDays: typeof m.period_days === 'number' ? m.period_days : 30,
    unlocked: m.unlocked === true,
    requiredRole: typeof m.required_role === 'string' ? m.required_role : undefined,
    roleSatisfied: typeof m.role_satisfied === 'boolean' ? m.role_satisfied : undefined,
    expiresAt: typeof m.expires_at === 'number' ? m.expires_at : undefined,
    listPriceFen: typeof m.list_price_fen === 'number' ? m.list_price_fen : undefined,
    bonusCredits: typeof m.bonus_credits === 'number' ? m.bonus_credits : undefined,
    groupName: typeof m.group_name === 'string' ? m.group_name : undefined,
  }
}

/** Result of {@link WorkbenchEntitlement.status}. */
export interface WorkbenchEntitlementStatus {
  /** Whether a YijuFang session exists at all. */
  readonly signedIn: boolean
  /** Whether the account is a YijuFang admin (all modules free). */
  readonly isAdmin: boolean
  /**
   * Whether this workbench is enabled market-side (global switch on and the
   * workbench not disabled). `false` hides every client entry point; absent
   * on older Hosts reads as enabled.
   */
  readonly workbenchEnabled?: boolean
  /**
   * Access enforcement owner: `managed` means the platform catalog decides
   * module unlock state; `open` means the workbench is self-contained and
   * every declared module is usable without platform billing. Absent on
   * older Hosts reads as `managed`.
   */
  readonly access?: 'managed' | 'open'
  /** Modules of this workbench with their unlock state. */
  readonly modules: readonly WorkbenchModuleStatus[]
}

/** One module's catalog row joined with its workbench key, for store surfaces listing every workbench. */
export interface WorkbenchCatalogModule extends WorkbenchModuleStatus {
  /** Catalog `workbench_key` owning this module. */
  readonly workbenchKey: string
}

/** Unfiltered catalog view across every registered workbench. */
export interface WorkbenchCatalogSnapshot {
  /** Whether a YijuFang session exists at all. */
  readonly signedIn: boolean
  /** Whether the account is a YijuFang admin (all modules free). */
  readonly isAdmin: boolean
  /** Global workbench switch; `false` disables every workbench. */
  readonly workbenchesEnabled: boolean
  /** Per-workbench enabled flag; unregistered keys read as enabled. */
  readonly workbenchEnabled: Readonly<Record<string, boolean>>
  /** Catalog workbench rows (key, display facts, enabled) for keys the snapshot lists. */
  readonly workbenches: readonly {
    readonly workbenchKey: string
    readonly name?: string
    readonly description?: string
    readonly icon?: string
    readonly enabled: boolean
  }[]
  /** Every listed module with its owning workbench key and unlock state. */
  readonly modules: readonly WorkbenchCatalogModule[]
}

/** Payment channel rendered as a scannable QR payload. */
export type WorkbenchPayChannel = 'alipay' | 'wechat'

/** Purchase result: pending payment plus the rendered QR payload. */
export interface WorkbenchPurchase {
  readonly outTradeNo: string
  readonly amount: number
  readonly subject: string
  /** Channel the QR payload was precreated for. */
  readonly payChannel: WorkbenchPayChannel
  /** Payment QR content to render; empty when the gateway returned none. */
  readonly qrCode: string
  /** Group-priced free claim: entitlement granted without a payment order. */
  readonly free?: boolean
}

interface CachedCatalog {
  readonly sessionKey: string
  readonly at: number
  readonly isAdmin: boolean
  readonly workbenchEnabled: boolean
  readonly modules: ReadonlyMap<string, WorkbenchModuleStatus>
}

/** Raw settings value of the YijuFang sign-in namespace. */
interface SessionFields {
  yijufangAccessToken?: unknown
  yijufangUserId?: unknown
  yijufangUploadToken?: unknown
}

/** One fetched catalog response, shared raw across every workbench's module filter. */
interface SharedCatalog {
  readonly sessionKey: string
  readonly at: number
  readonly isAdmin: boolean
  /** Global workbench switch; `false` disables every workbench. */
  readonly workbenchesEnabled: boolean
  /** Per-workbench-key enabled flag; unregistered keys read as enabled. */
  readonly workbenchEnabled: ReadonlyMap<string, boolean>
  /** Catalog workbench rows as returned, for unfiltered store views. */
  readonly workbenches: readonly { readonly workbenchKey: string; readonly name?: string; readonly enabled: boolean }[]
  readonly modules: readonly CatalogModule[]
}

/**
 * App-wide owner of shared YijuFang state: the catalog endpoint reports every
 * workbench's modules, and every instance reads the same sign-in session, so
 * one request/in-flight read and one session snapshot serve all entitlement
 * instances instead of each workbench refetching on its own clock.
 */
class YijuFangHub {
  cache: SharedCatalog | undefined
  pending: { readonly sessionKey: string; readonly task: Promise<SharedCatalog> } | undefined
  sessionCache: { readonly value: SessionFields | undefined; readonly at: number } | undefined
  /** Whether the account settings namespace has described at least once this run. */
  sessionNsSeen = false
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Shared YijuFang catalog/session state; provided on the root context by the first entitlement instance. */
    yijufangHub: YijuFangHub
  }
}

/**
 * Entitlement service for one workbench. Workbench plugins provide an
 * instance under their own Context key; controllers inject it to gate
 * every operation.
 */
export class WorkbenchEntitlement {
  /**
   * @param ctx - Host context; the settings service is resolved lazily because
   * it is an optional peer of this plugin.
   * @param apiBase - YijuFang API origin.
   * @param workbenchKey - catalog `workbench_key` this service governs.
   * @param adminBaseModule - base module administrators may use for unlisted submodules.
   */
  constructor(
    private readonly ctx: Context,
    private readonly apiBase: string,
    private readonly workbenchKey: string,
    private readonly adminBaseModule?: string,
  ) {
    ctx.on('settings/document-updated', (ns: string) => {
      if (ns !== SESSION_NAMESPACE) return
      const hub = this.ctx.get('yijufangHub')
      if (hub === undefined) return
      hub.sessionCache = undefined
      hub.sessionNsSeen = false
    })
  }

  /** Raw settings value of the YijuFang sign-in namespace, reused across gated calls. */
  private sessionValue(): SessionFields | undefined {
    const settings = this.ctx.get('settings') as SettingsReader | undefined
    if (settings === undefined) return undefined
    const hub = this.hub()
    const cached = hub.sessionCache
    if (cached !== undefined && Date.now() - cached.at < SESSION_VALUE_TTL_MS) return cached.value
    const descriptor = settings.describe().find(d => d.ns === SESSION_NAMESPACE)
    if (descriptor === undefined) {
      // The namespace may still be booting; never cache its absence.
      hub.sessionNsSeen = false
      return undefined
    }
    hub.sessionNsSeen = true
    const value = descriptor.value as SessionFields | undefined
    hub.sessionCache = { value, at: Date.now() }
    return value
  }

  /** Resolve the YijuFang session from the settings document, if signed in. */
  private session(): YijuFangSession | undefined {
    const value = this.sessionValue()
    const accessToken = value?.yijufangAccessToken
    const userId = value?.yijufangUserId
    if (typeof accessToken !== 'string' || accessToken.length === 0) return undefined
    if (typeof userId !== 'number' || !Number.isFinite(userId)) return undefined
    return { accessToken, userId }
  }

  /**
   * Resolve the session, tolerating the boot race where the account plugin's
   * settings namespace is not describable until its fiber activates. A
   * namespace that already describes but carries no token is a real sign-out.
   */
  private async sessionReady(): Promise<YijuFangSession | undefined> {
    const settings = this.ctx.get('settings') as SettingsReader | undefined
    if (settings === undefined || this.hub().sessionNsSeen
      || settings.describe().some(d => d.ns === SESSION_NAMESPACE)) {
      return this.session()
    }
    const deadline = Date.now() + SESSION_READY_TIMEOUT_MS
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 100))
      if (settings.describe().some(d => d.ns === SESSION_NAMESPACE)) return this.session()
    }
    return this.session()
  }

  /**
   * Resolve the session plus the upload credential issued at sign-in. The
   * OSS upload route requires all three fields; callers treat `undefined` as
   * "re-authenticate".
   * @returns upload-ready credentials, or undefined while unconfigured.
   */
  uploadSession(): YijuFangUploadSession | undefined {
    const value = this.sessionValue()
    const accessToken = value?.yijufangAccessToken
    const userId = value?.yijufangUserId
    const uploadToken = value?.yijufangUploadToken
    if (typeof accessToken !== 'string' || accessToken.length === 0) return undefined
    if (typeof userId !== 'number' || !Number.isFinite(userId)) return undefined
    if (typeof uploadToken !== 'string' || uploadToken.length === 0) return undefined
    return { accessToken, userId, uploadToken }
  }

  private async api<T>(path: string, session: YijuFangSession, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.apiBase}${path}`, {
      ...init,
      signal: AbortSignal.timeout(MARKET_REQUEST_TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        'new-api-user': String(session.userId),
        ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(init?.headers as Record<string, string> | undefined),
      },
    })
    const body = await response.json().catch(() => undefined) as {
      success?: boolean
      message?: string
      code?: number
      data?: T
    } | undefined
    if (!response.ok || body?.success === false) {
      if (response.status === 401 || body?.code === 401) {
        await this.clearSession()
        throw new Error('workbench locked: YijuFang session expired, sign in again')
      }
      throw new Error(body?.message ?? `yijufang request failed: HTTP ${response.status}`)
    }
    return (body?.data ?? body) as T
  }

  /**
   * Drop the persisted session fields so every surface derives signed-out.
   * The `sk-` credential and provider route go with it: a dead session must
   * not leave model calls running on the minted key; the next sign-in
   * rewrites both.
   */
  private async clearSession(): Promise<void> {
    const hub = this.ctx.get('yijufangHub')
    if (hub !== undefined) hub.sessionCache = undefined
    const settings = this.ctx.get('settings') as SettingsReader | undefined
    const clears: Promise<unknown>[] = []
    if (settings?.mutate !== undefined) {
      clears.push(settings.mutate(SESSION_NAMESPACE, [
        { op: 'unset', path: ['yijufangAccessToken'] },
        { op: 'unset', path: ['yijufangUserId'] },
        { op: 'unset', path: ['yijufangUploadToken'] },
      ]))
      clears.push(settings.mutate(LLM_SETTINGS_NS, [
        { op: 'unset', path: ['providers', PROVIDER_ROUTE] },
      ]))
    }
    const credentials = this.ctx.get('credentials')
    if (credentials !== undefined) {
      clears.push(credentials.unset(credentialRef(API_KEY_CREDENTIAL_REF)))
    }
    const results = await Promise.allSettled(clears)
    for (const result of results) {
      if (result.status === 'rejected') {
        this.ctx.logger.warn('workbench: failed to clear expired YijuFang session', result.reason)
      }
    }
  }

  /** The app-wide YijuFang state hub, provided on the root context by the first instance to ask. */
  private hub(): YijuFangHub {
    const existing = this.ctx.get('yijufangHub')
    if (existing !== undefined) return existing
    const hub = new YijuFangHub()
    this.ctx[Context.root].provide('yijufangHub', hub)
    return hub
  }

  /** Fetch (or reuse) the module catalog for the current session. */
  private async catalog(session: YijuFangSession): Promise<CachedCatalog> {
    const sessionKey = `${session.userId}:${session.accessToken}`
    const shared = this.hub().cache
    const data = shared !== undefined && shared.sessionKey === sessionKey && Date.now() - shared.at < CATALOG_TTL_MS
      ? shared
      : await this.fetchCatalog(session, sessionKey)
    const modules = new Map<string, WorkbenchModuleStatus>()
    for (const m of data.modules) {
      if (m.workbench_key !== this.workbenchKey) continue
      const status = toModuleStatus(m)
      if (status !== undefined) modules.set(status.moduleKey, status)
    }
    const wbFlag = data.workbenchEnabled.get(this.workbenchKey)
    return {
      sessionKey: data.sessionKey,
      at: data.at,
      isAdmin: data.isAdmin,
      workbenchEnabled: data.workbenchesEnabled && wbFlag !== false,
      modules,
    }
  }

  /**
   * Unfiltered catalog view for surfaces that list every registered
   * workbench (the workbench store). The `workbenchKey` this instance was
   * built for does not apply; any instance may call it.
   * @returns catalog facts across all workbenches; `signedIn:false` and an
   *   empty module list when no session exists.
   */
  async catalogSnapshot(): Promise<WorkbenchCatalogSnapshot> {
    const session = await this.sessionReady()
    if (session === undefined) {
      return {
        signedIn: false, isAdmin: false, workbenchesEnabled: true, workbenchEnabled: {}, workbenches: [], modules: [],
      }
    }
    const data = await this.fetchCatalog(session, `${session.userId}:${session.accessToken}`)
    const workbenchEnabled: Record<string, boolean> = {}
    for (const [key, enabled] of data.workbenchEnabled) workbenchEnabled[key] = data.workbenchesEnabled && enabled
    const modules: WorkbenchCatalogModule[] = []
    for (const m of data.modules) {
      const status = toModuleStatus(m)
      if (status === undefined || m.workbench_key === undefined) continue
      modules.push({ workbenchKey: m.workbench_key, ...status })
    }
    return {
      signedIn: true,
      isAdmin: data.isAdmin,
      workbenchesEnabled: data.workbenchesEnabled,
      workbenchEnabled,
      workbenches: data.workbenches,
      modules,
    }
  }

  /** One catalog request per session across every workbench; concurrent readers share the in-flight task. */
  private async fetchCatalog(session: YijuFangSession, sessionKey: string): Promise<SharedCatalog> {
    const hub = this.hub()
    if (hub.pending !== undefined && hub.pending.sessionKey === sessionKey) return hub.pending.task
    const task = this.api<CatalogResponse>('/api/market/workbench/catalog', session).then((data) => {
      const workbenchEnabled = new Map<string, boolean>()
      for (const w of data.workbenches ?? []) {
        if (w.workbench_key !== undefined) workbenchEnabled.set(w.workbench_key, w.enabled !== false)
      }
      const shared: SharedCatalog = {
        sessionKey,
        at: Date.now(),
        isAdmin: data.is_admin === true,
        workbenchesEnabled: data.workbenches_enabled !== false,
        workbenchEnabled,
        workbenches: (data.workbenches ?? []).flatMap((w) => {
          if (w.workbench_key === undefined) return []
          return [{
            workbenchKey: w.workbench_key,
            ...(w.name === undefined ? {} : { name: w.name }),
            ...(w.description === undefined ? {} : { description: w.description }),
            ...(w.icon === undefined ? {} : { icon: w.icon }),
            enabled: w.enabled !== false,
          }]
        }),
        modules: data.modules ?? [],
      }
      hub.cache = shared
      return shared
    })
    const entry = { sessionKey, task }
    hub.pending = entry
    try {
      return await task
    } finally {
      if (hub.pending === entry) hub.pending = undefined
    }
  }

  /**
   * Authenticated JSON request against the YijuFang market API for the
   * current session. Workbenches whose data lives server-side (market
   * workbenches) call this for reads; it carries no entitlement check —
   * callers gate through {@link assertAccess} first.
   * @param path - API path below the configured base (e.g. `/api/market/leader/demands`).
   * @param init - Optional fetch init; JSON bodies are encoded by the caller.
   * @returns the unwrapped `data` payload.
   */
  async request<T>(path: string, init?: RequestInit): Promise<T> {
    const session = await this.sessionReady()
    if (session === undefined) {
      throw new Error('workbench locked: sign in to YijuFang first')
    }
    return this.api<T>(path, session, init)
  }

  /**
   * Report this workbench's modules and unlock state for the signed-in user.
   * @returns catalog view; `signedIn:false` when no YijuFang session exists.
   */
  async status(): Promise<WorkbenchEntitlementStatus> {
    const session = await this.sessionReady()
    if (session === undefined) {
      return { signedIn: false, isAdmin: false, access: 'managed', workbenchEnabled: true, modules: [] }
    }
    const catalog = await this.catalog(session)
    return {
      signedIn: true,
      isAdmin: catalog.isAdmin,
      access: 'managed',
      workbenchEnabled: catalog.workbenchEnabled,
      modules: [...catalog.modules.values()],
    }
  }

  /**
   * Enforcement gate for Remote operations: throws when the module is not
   * unlocked for the current session. Called at every operation boundary.
   * @param moduleKey - catalog module key (e.g. `craft.workbench`).
   * @param runtime - When true, also reject an expired grant or an account change during discovery.
   * @throws when signed out, unreachable, or the module is locked/unknown.
   */
  async assertAccess(moduleKey: string, runtime: boolean = false): Promise<void> {
    const session = await this.sessionReady()
    if (session === undefined) {
      throw new Error('workbench locked: sign in to YijuFang first')
    }
    const catalog = await this.catalog(session)
    if (!catalog.workbenchEnabled) {
      throw new Error(`workbench disabled: "${this.workbenchKey}" is not enabled`)
    }
    const mod = catalog.modules.get(moduleKey)
    const adminBase = mod === undefined && catalog.isAdmin && this.adminBaseModule !== undefined
      && moduleKey.startsWith(`${this.workbenchKey}.`)
      ? catalog.modules.get(this.adminBaseModule)
      : undefined
    const grant = mod ?? adminBase
    if (grant === undefined) {
      throw new Error(`workbench locked: module "${moduleKey}" is not configured`)
    }
    if (!grant.unlocked) {
      if (grant.roleSatisfied === false) {
        const roleName = grant.requiredRole === 'merchant' ? 'merchant'
          : grant.requiredRole === 'guest' ? 'guest' : grant.requiredRole
        throw new Error(`workbench locked: module "${moduleKey}" requires ${roleName ?? 'market'} identity`)
      }
      throw new Error(`workbench locked: module "${moduleKey}" requires purchase`)
    }
    if (runtime || adminBase !== undefined) {
      const current = this.session()
      if (current?.userId !== session.userId || current.accessToken !== session.accessToken) {
        throw new Error('workbench locked: YijuFang session changed')
      }
    }
    // Expiry is a property of the grant itself: every access boundary enforces
    // it, not only long-running runtime callers.
    if (grant.expiresAt !== undefined && grant.expiresAt > 0 && grant.expiresAt * 1000 <= Date.now()) {
      throw new Error(`workbench locked: module "${moduleKey}" has expired`)
    }
  }

  /**
   * Start a purchase for one module: creates the pending payment, then
   * precreates the channel's QR order. Status polling uses {@link payStatus}.
   * @param moduleKey - catalog module key.
   * @param payChannel - payment channel; both render as a scannable QR payload.
   * @returns pending payment facts including the QR payload.
   */
  async purchase(moduleKey: string, payChannel: WorkbenchPayChannel = 'alipay'): Promise<WorkbenchPurchase> {
    const session = await this.sessionReady()
    if (session === undefined) throw new Error('sign in to YijuFang first')
    const pay = await this.api<{ out_trade_no?: string; amount?: number; subject?: string; paid?: boolean; free_granted?: boolean }>(
      `/api/market/workbench/modules/${encodeURIComponent(moduleKey)}/pay`,
      session, { method: 'POST', body: '{}' },
    )
    if (pay.free_granted === true) {
      this.hub().cache = undefined
      return {
        outTradeNo: '',
        amount: 0,
        subject: typeof pay.subject === 'string' ? pay.subject : moduleKey,
        payChannel,
        qrCode: '',
        free: true,
      }
    }
    if (pay.paid === true || pay.out_trade_no === undefined || pay.out_trade_no.length === 0) {
      throw new Error('module is already active')
    }
    const precreate = await this.api<{ qr_code?: string }>(
      '/api/market/pay/precreate',
      session,
      { method: 'POST', body: JSON.stringify({ out_trade_no: pay.out_trade_no, pay_channel: payChannel }) },
    )
    return {
      outTradeNo: pay.out_trade_no,
      amount: typeof pay.amount === 'number' ? pay.amount : 0,
      subject: typeof pay.subject === 'string' ? pay.subject : moduleKey,
      payChannel,
      qrCode: typeof precreate.qr_code === 'string' ? precreate.qr_code : '',
    }
  }

  /**
   * Poll one purchase flow's status.
   * @param outTradeNo - payment order number from {@link purchase}.
   * @returns raw flow status (0 pending / 1 paid); the catalog cache is
   * dropped on paid so the next {@link status} reflects the unlock.
   */
  async payStatus(outTradeNo: string): Promise<{ status: number }> {
    if (outTradeNo === '') {
      // Free group claim has no payment order; the grant already happened.
      this.hub().cache = undefined
      return { status: 1 }
    }
    const session = await this.sessionReady()
    if (session === undefined) throw new Error('sign in to YijuFang first')
    const data = await this.api<{ status?: number }>(
      `/api/market/pay/flows/${encodeURIComponent(outTradeNo)}/status`, session)
    const status = typeof data.status === 'number' ? data.status : 0
    if (status === 1) this.hub().cache = undefined
    return { status }
  }
}
