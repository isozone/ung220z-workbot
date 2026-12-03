/**
 * Request and result types for the 光猫工作台 workbench Remote API.
 * Credential plaintext appears ONLY in `Ung220zCredentialReveal`; every other
 * shape carries opaque refs and masked metadata.
 * @module @isozone/dsh-api-ung220z-controller/types
 */

import type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
} from '@deepseek-ai/dsh-workbench-kit'

/** One registered ONT device; the web password never crosses the wire. */
export interface Ung220zDeviceView {
  readonly id: string
  readonly name: string
  readonly ip: string
  readonly mac: string
  readonly username: string
  readonly hasPassword: boolean
  readonly createdAt: string
  readonly updatedAt: string
}

/** Fields for registering one device. */
export interface Ung220zDeviceInput {
  readonly name: string
  readonly ip: string
  readonly mac?: string
  readonly username?: string
  readonly password?: string
}

/** Partial device update; an empty password keeps the stored one. */
export interface Ung220zDevicePatch extends Partial<Ung220zDeviceInput> {
  readonly id: string
}

/** Credential kinds the tool reports. */
export type Ung220zCredentialKind =
  | 'admin' | 'web_admin' | 'web_user' | 'account'
  | 'telnet' | 'pppoe' | 'root' | 'wifi'

/** One credential reference plus masked metadata — the agent-safe shape. */
export interface Ung220zCredentialView {
  /** Opaque reference (`cred:` identity); the only credential-shaped value agents see. */
  readonly ref: string
  readonly kind: Ung220zCredentialKind
  /** Masked username; never the password. */
  readonly username: string
  readonly ssid: string
  readonly placeholder: boolean
  readonly createdAt: string
}

/** Extraction lifecycle states. */
export type Ung220zExtractionStatus = 'running' | 'succeeded' | 'failed'

/** One extraction run with its credential references. */
export interface Ung220zExtractionView {
  readonly id: string
  readonly deviceId: string
  readonly deviceName: string
  readonly ip: string
  readonly family: string
  readonly status: Ung220zExtractionStatus
  readonly exitCode: number | null
  readonly error: string
  readonly logTail: string
  readonly startedAt: string
  readonly finishedAt: string | null
  readonly credentials: readonly Ung220zCredentialView[]
}

/** Python toolchain preflight result. */
export interface Ung220zToolchainStatus {
  readonly python: string | null
  readonly toolDir: string
  readonly script: string
  readonly ready: boolean
}

/** Id-addressed requests. */
export interface Ung220zIdRequest {
  readonly id: string
}

/** Credential reveal request; gated server-side. */
export interface Ung220zRevealRequest {
  readonly ref: string
}

/** Plaintext credential — returned ONLY by the gated reveal method. */
export interface Ung220zCredentialReveal {
  readonly username: string
  readonly password: string
  readonly kind: Ung220zCredentialKind
  readonly ssid: string
}

/** Purchase request. */
export interface Ung220zWorkbenchPurchaseRequest {
  readonly moduleKey: string
  readonly payChannel?: WorkbenchPayChannel
}

/** Pay-status request. */
export interface Ung220zWorkbenchPayStatusRequest {
  readonly outTradeNo: string
}

export type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
}
