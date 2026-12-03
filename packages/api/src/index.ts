/**
 * Host 光猫工作台 workbench Remote owner: device registry, extraction runs,
 * and the credential vault. Every business method enforces the manifest
 * module key; credential plaintext is reachable only through the gated
 * `revealCredential` — all other surfaces carry opaque refs.
 * @module @isozone/dsh-api-ung220z-controller
 */

import { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import {
  Ung220zDeviceId, Ung220zExtractionId, Ung220zCredentialRef,
} from '@isozone/dsh-workbench-ung220z'
// Type-only: the `ung220zWorkbench`/`ung220zWorkbenchEntitlement` Context merges.
import type {} from '@isozone/dsh-workbench-ung220z'
import type {
  Ung220zCredentialReveal, Ung220zDeviceInput, Ung220zDevicePatch, Ung220zDeviceView,
  Ung220zExtractionView, Ung220zIdRequest, Ung220zRevealRequest, Ung220zToolchainStatus,
  Ung220zWorkbenchPayStatusRequest, Ung220zWorkbenchPurchaseRequest,
  WorkbenchEntitlementStatus, WorkbenchPurchase,
} from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 光猫工作台 workbench Remote namespace owner. */
    ung220zWorkbenchController: Ung220zWorkbenchController
  }
}

/** Host service backing the generated `ctx.remote.ung220zWorkbench` namespace. */
export class Ung220zWorkbenchController extends TypertRemoteService {
  static inject = ['remoteAccess', 'typert', 'ung220zWorkbench', 'ung220zWorkbenchEntitlement']

  /**
   * @param ctx - Host context containing the workbench services.
   */
  constructor(ctx: Context) {
    super(ctx, 'ung220zWorkbenchController', { namespace: 'ung220zWorkbench' })
  }

  /** Entitlement gate shared by every business operation. */
  private requireAccess(): Promise<void> {
    return this.ctx.ung220zWorkbenchEntitlement.assertAccess('ung220z.core')
  }

  // ── toolchain ──────────────────────────────────────────────────────────

  /** Python toolchain preflight.
   * @returns interpreter/script resolution and readiness.
   */
  @Remote('toolchain')
  async toolchain(): Promise<Ung220zToolchainStatus> {
    await this.requireAccess()
    const status = this.ctx.ung220zWorkbench.toolchainStatus()
    return { ...status, python: status.python ?? null }
  }

  // ── devices ────────────────────────────────────────────────────────────

  /** List registered devices; passwords are never returned.
   * @returns every stored device.
   */
  @Remote('listDevices')
  async listDevices(): Promise<Ung220zDeviceView[]> {
    await this.requireAccess()
    return this.ctx.ung220zWorkbench.listDevices()
  }

  /** Register one device.
   * @param request - device fields including the web password (Host-side only).
   * @returns the stored device view.
   */
  @Remote('addDevice')
  async addDevice(request: Ung220zDeviceInput): Promise<Ung220zDeviceView> {
    await this.requireAccess()
    return this.ctx.ung220zWorkbench.addDevice(request)
  }

  /** Update one device; an empty password keeps the stored one.
   * @param request - device id plus patch fields.
   * @returns the updated device view, or undefined when unknown.
   */
  @Remote('updateDevice')
  async updateDevice(request: Ung220zDevicePatch): Promise<Ung220zDeviceView | undefined> {
    await this.requireAccess()
    const { id, ...patch } = request
    return this.ctx.ung220zWorkbench.updateDevice(Ung220zDeviceId(id), patch)
  }

  /** Remove one device.
   * @param request - device id.
   * @returns whether the device existed.
   */
  @Remote('removeDevice')
  async removeDevice(request: Ung220zIdRequest): Promise<{ readonly deleted: boolean }> {
    await this.requireAccess()
    return { deleted: await this.ctx.ung220zWorkbench.removeDevice(Ung220zDeviceId(request.id)) }
  }

  // ── extractions ────────────────────────────────────────────────────────

  /** Start an extraction run for one device.
   * @param request - device id.
   * @returns the running extraction view.
   */
  @Remote('extract')
  async extract(request: Ung220zIdRequest): Promise<Ung220zExtractionView> {
    await this.requireAccess()
    return this.ctx.ung220zWorkbench.extract(Ung220zDeviceId(request.id))
  }

  /** List extraction runs, newest first.
   * @param request - optional limit (default handled Host-side).
   * @returns extraction views with masked credential refs.
   */
  @Remote('listExtractions')
  async listExtractions(request?: { readonly limit?: number }): Promise<Ung220zExtractionView[]> {
    await this.requireAccess()
    return this.ctx.ung220zWorkbench.listExtractions(request?.limit)
  }

  /** One extraction run.
   * @param request - extraction id.
   * @returns the extraction view, or undefined when unknown.
   */
  @Remote('getExtraction')
  async getExtraction(request: Ung220zIdRequest): Promise<Ung220zExtractionView | undefined> {
    await this.requireAccess()
    return this.ctx.ung220zWorkbench.getExtraction(Ung220zExtractionId(request.id))
  }

  /**
   * Reveal one credential's plaintext — the ONLY Remote path returning real
   * secret material. Gated by the module entitlement; the UI calls it solely
   * from the explicit 查看凭据 action.
   * @param request - opaque credential ref.
   * @returns plaintext credential, or undefined when unknown.
   */
  @Remote('revealCredential')
  async revealCredential(request: Ung220zRevealRequest): Promise<Ung220zCredentialReveal | undefined> {
    await this.requireAccess()
    return this.ctx.ung220zWorkbench.revealCredential(Ung220zCredentialRef(request.ref))
  }

  // ── entitlement ────────────────────────────────────────────────────────

  /** Report module unlock state for the signed-in account.
   * @returns catalog status; `access: 'open'` marks a self-contained workbench.
   */
  @Remote('entitlement')
  entitlement(): Promise<WorkbenchEntitlementStatus> {
    return this.ctx.ung220zWorkbenchEntitlement.status()
  }

  /** Start a module purchase; open-mode workbenches reject it.
   * @param request - module key and pay channel.
   * @returns pending payment facts.
   */
  @Remote('purchase')
  purchase(request: Ung220zWorkbenchPurchaseRequest): Promise<WorkbenchPurchase> {
    return this.ctx.ung220zWorkbenchEntitlement.purchase(request.moduleKey, request.payChannel)
  }

  /** Poll one purchase flow's status.
   * @param request - payment order number.
   * @returns raw flow status (0 pending / 1 paid).
   */
  @Remote('payStatus')
  payStatus(request: Ung220zWorkbenchPayStatusRequest): Promise<{ status: number }> {
    return this.ctx.ung220zWorkbenchEntitlement.payStatus(request.outTradeNo)
  }
}

export default Ung220zWorkbenchController
