/**
 * 光猫工作台 workbench, browser half: mounts its own Remote contribution
 * (external cards are not in the static api-remotes assembly), then
 * contributes the card to `workbench.card` and the main panel.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import remote from '@isozone/dsh-api-ung220z-controller/remote'
import type {} from '@isozone/dsh-api-ung220z-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { WorkbenchEntitlementStatus } from '@isozone/dsh-api-ung220z-controller/client'
import { Ung220zWorkbenchCard } from './Ung220zWorkbenchCard.tsx'
import { Ung220zWorkbenchPage } from './Ung220zWorkbenchPage.tsx'
import { en, zh, type Ung220zLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 光猫工作台 workbench page copy. */
    'workbenchUng220z': Ung220zLocaleKey
  }
  interface SlotMap {
    /**
     * One workbench card on the Workbenches page. The published
     * plugin-manager types predate this slot; the running shell provides it.
     * Kept in sync with ui-plugin-manager's slot-contract entry.
     */
    'workbench.card': { kind: 'list'; scope: 'root' }
  }
}

/** Dictionary namespace owned by this plugin. */
export const NS = 'workbenchUng220z'

/** The id of this workbench's main panel. */
export const PANEL_ID = 'workbench-ung220z' as MainPanelId

/** Entitlement snapshot shared by the card and the page. */
export type Ung220zEntitlementState = WorkbenchEntitlementStatus | 'loading' | 'error'

/** Services required before the Remote contribution mounts. */
export const inject = ['remote', 'slots', 'locale', 'layout']

/**
 * Mount the Remote contribution, then the card and panel registrations.
 * @param ctx - browser plugin context.
 * @returns the disposer that withdraws the UI, then the Remote.
 */
export async function apply(ctx: ClientContext): Promise<() => Promise<void>> {
  const unmountRemote = await ctx.remote.$mount(remote)
  const entitlement = createSnapshotStore<Ung220zEntitlementState>('loading')
  let active = true
  let request = 0
  const loadEntitlement = (): void => {
    const current = ++request
    void ctx.remote.ung220zWorkbench.entitlement().then((result) => {
      if (active && current === request) entitlement.set(result.ok ? result.value : 'error')
    }).catch(() => {
      if (active && current === request) entitlement.set('error')
    })
  }
  loadEntitlement()
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-ung220z: dictionaries')
  const remoteCall = async <T>(call: () => Promise<{ ok: true; value: T } | { ok: false }>): Promise<T> => {
    const result = await call()
    if (!result.ok) throw new Error('ung220zWorkbench call failed')
    return result.value
  }
  ctx.slots.inject('workbench.card', () => ctx.slots.register({
    name: 'workbench.card',
    id: PANEL_ID,
    order: 50,
    locale: NS,
    inject: () => ({
      open: () => { ctx.layout.selectPanel(PANEL_ID) },
      refreshEntitlement: loadEntitlement,
      hooks: { entitlement },
    }),
  }, Ung220zWorkbenchCard))
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({
      toolchain: () => remoteCall(() => ctx.remote.ung220zWorkbench.toolchain()),
      listDevices: () => remoteCall(() => ctx.remote.ung220zWorkbench.listDevices()),
      addDevice: input => remoteCall(() => ctx.remote.ung220zWorkbench.addDevice(input)),
      removeDevice: async id => (await remoteCall(() => ctx.remote.ung220zWorkbench.removeDevice({ id }))).deleted,
      extract: id => remoteCall(() => ctx.remote.ung220zWorkbench.extract({ id })),
      listExtractions: () => remoteCall(() => ctx.remote.ung220zWorkbench.listExtractions()),
      revealCredential: ref => remoteCall(() => ctx.remote.ung220zWorkbench.revealCredential({ ref })),
    }),
  }, Ung220zWorkbenchPage))
  return async () => {
    active = false
    await unmountRemote()
  }
}
