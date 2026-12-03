/**
 * 光猫工作台 workbench controller, browser face: type-only projection of the
 * generated Remote surface for `ctx.remote.ung220zWorkbench`.
 * @module @isozone/dsh-api-ung220z-controller/client
 */

import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  Ung220zCredentialReveal, Ung220zDeviceInput, Ung220zDevicePatch, Ung220zDeviceView,
  Ung220zExtractionView, Ung220zIdRequest, Ung220zRevealRequest, Ung220zToolchainStatus,
  Ung220zWorkbenchPayStatusRequest, Ung220zWorkbenchPurchaseRequest,
  WorkbenchEntitlementStatus, WorkbenchPurchase,
} from '../types.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    'ung220zWorkbench': {
      readonly toolchain: () => Promise<RemoteResult<Ung220zToolchainStatus>>
      readonly listDevices: () => Promise<RemoteResult<Ung220zDeviceView[]>>
      readonly addDevice: (request: Ung220zDeviceInput) => Promise<RemoteResult<Ung220zDeviceView>>
      readonly updateDevice: (request: Ung220zDevicePatch) => Promise<RemoteResult<Ung220zDeviceView | undefined>>
      readonly removeDevice: (request: Ung220zIdRequest) => Promise<RemoteResult<{ readonly deleted: boolean }>>
      readonly extract: (request: Ung220zIdRequest) => Promise<RemoteResult<Ung220zExtractionView>>
      readonly listExtractions: (request?: { readonly limit?: number }) => Promise<RemoteResult<Ung220zExtractionView[]>>
      readonly getExtraction: (request: Ung220zIdRequest) => Promise<RemoteResult<Ung220zExtractionView | undefined>>
      readonly revealCredential: (request: Ung220zRevealRequest) => Promise<RemoteResult<Ung220zCredentialReveal | undefined>>
      readonly entitlement: () => Promise<RemoteResult<WorkbenchEntitlementStatus>>
      readonly purchase: (request: Ung220zWorkbenchPurchaseRequest) => Promise<RemoteResult<WorkbenchPurchase>>
      readonly payStatus: (request: Ung220zWorkbenchPayStatusRequest) => Promise<RemoteResult<{ status: number }>>
    }
  }
}

export type {
  Ung220zCredentialKind, Ung220zCredentialReveal, Ung220zCredentialView,
  Ung220zDeviceInput, Ung220zDevicePatch, Ung220zDeviceView,
  Ung220zExtractionStatus, Ung220zExtractionView,
  Ung220zIdRequest, Ung220zRevealRequest, Ung220zToolchainStatus,
  Ung220zWorkbenchPayStatusRequest, Ung220zWorkbenchPurchaseRequest,
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel,
  WorkbenchPurchase,
} from '../types.ts'
