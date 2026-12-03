/**
 * The 光猫工作台 card on the Workbenches page: name, description, and the
 * self-developed badge an `open`-mode workbench reports through its
 * entitlement status.
 */
import type { ReactNode } from 'react'
import { WorkbenchCard } from './WorkbenchCard.tsx'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { WorkbenchEntitlementStatus } from '@isozone/dsh-api-ung220z-controller/client'

/** Entitlement snapshot shared by the card and the page. */
export type Ung220zEntitlementState = WorkbenchEntitlementStatus | 'loading' | 'error'

/** Values the apply closure injects into the card entry. */
export interface Ung220zCardInjected {
  /** Open this workbench's main panel. */
  readonly open: () => void
  /** Re-read the entitlement snapshot from the Host. */
  readonly refreshEntitlement: () => void
  /** Shared entitlement snapshot; `useEntitlement` binds it for render. */
  readonly hooks: { readonly entitlement: ObservableSnapshot<Ung220zEntitlementState> }
}

export type Ung220zCardProps = PropsRuntime<'workbench.card'>
  & PropsLocale<'workbenchUng220z'>
  & InjectFace<Ung220zCardInjected>

/**
 * Render the workbench card.
 * @param props - slot runtime, locale, and injected callbacks/hook.
 * @returns the card element.
 */
export function Ung220zWorkbenchCard({ t, open, refreshEntitlement, useEntitlement }: Ung220zCardProps): ReactNode {
  const state = useEntitlement(value => value)
  const selfDeveloped = state !== 'loading' && state !== 'error' && state.access === 'open'
  return <WorkbenchCard
    title={t('panel')}
    description={t('cardDesc')}
    status={selfDeveloped ? t('cardOpen') : undefined}
    badge={selfDeveloped ? t('badgeSelfDeveloped') : undefined}
    onClick={() => {
      refreshEntitlement()
      open()
    }}
  />
}
