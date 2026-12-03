/**
 * Backward-compatible re-export: the generic YijuFang entitlement lives in
 * `@deepseek-ai/dsh-workbench-entitlement`. This workbench keeps its own
 * Context service key and catalog `workbench_key`.
 * @module @isozone/dsh-workbench-ung220z/entitlement
 */

import { WorkbenchEntitlement } from '@deepseek-ai/dsh-workbench-entitlement'

export {
  WorkbenchEntitlement as Ung220zWorkbenchEntitlement,
  DEFAULT_YIJUFANG_API_BASE,
} from '@deepseek-ai/dsh-workbench-entitlement'
export type {
  WorkbenchEntitlementStatus, WorkbenchModuleStatus, WorkbenchPayChannel, WorkbenchPurchase,
} from '@deepseek-ai/dsh-workbench-entitlement/types'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 光猫 workbench entitlement gate (YijuFang `ung220z` modules). */
    ung220zWorkbenchEntitlement: WorkbenchEntitlement
  }
}
