/**
 * Open entitlement: the `open`-mode counterpart of
 * {@link WorkbenchEntitlement}. It performs no sign-in or catalog lookup —
 * every declared module reports unlocked and every access check passes — so
 * a self-contained workbench card works without a YijuFang session, for
 * offline deployments, and for third-party cards that follow the manifest
 * contract without market registration.
 * @module @deepseek-ai/dsh-workbench-kit/open-entitlement
 */

import type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
} from '@deepseek-ai/dsh-workbench-entitlement'

/**
 * Entitlement instance for `open`-mode workbenches. Mirrors the public
 * surface of {@link WorkbenchEntitlement} so controllers and Remote methods
 * stay identical across modes; only the enforcement differs.
 */
export class OpenWorkbenchEntitlement {
  /**
   * @param workbenchKey - catalog-style key this instance reports; kept for
   * status symmetry even though no catalog lookup happens.
   * @param moduleKeys - module keys reported as unlocked free modules.
   */
  constructor(
    private readonly workbenchKey: string,
    private readonly moduleKeys: readonly string[],
  ) {}

  /**
   * Report every declared module unlocked. `signedIn`/`workbenchEnabled` are
   * true and `access` is `open` so clients skip sign-in prompts, purchase
   * UI, and render the self-developed badge.
   * @returns the always-unlocked catalog view.
   */
  status(): Promise<WorkbenchEntitlementStatus> {
    return Promise.resolve({
      signedIn: true,
      isAdmin: false,
      access: 'open',
      workbenchEnabled: true,
      modules: this.moduleKeys.map((moduleKey): WorkbenchModuleStatus => ({
        moduleKey,
        name: moduleKey,
        billingType: 'free',
        priceFen: 0,
        periodDays: 0,
        unlocked: true,
      })),
    })
  }

  /**
   * No-op gate: open workbenches impose no module access checks.
   * @param _moduleKey - accepted for signature parity; unused.
   * @param _runtime - accepted for signature parity; unused.
   */
  assertAccess(_moduleKey: string, _runtime?: boolean): Promise<void> {
    return Promise.resolve()
  }
  /**
   * Open modules are free; there is nothing to purchase.
   * @param _moduleKey - accepted for signature parity; unused.
   * @param _payChannel - accepted for signature parity; unused.
   * @throws always — callers should not reach purchase on an open workbench.
   */
  purchase(_moduleKey: string, _payChannel?: WorkbenchPayChannel): Promise<WorkbenchPurchase> {
    return Promise.reject(new Error(`workbench module "${this.workbenchKey}" is open access; nothing to purchase`))
  }

  /**
   * Open workbenches have no payment orders; report paid so pollers settle.
   * @param _outTradeNo - accepted for signature parity; unused.
   * @returns a settled status.
   */
  payStatus(_outTradeNo: string): Promise<{ status: number }> {
    return Promise.resolve({ status: 1 })
  }
}
