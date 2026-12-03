/**
 * Local copy of the shared workbench entry card. The published
 * `dsh-client-ui-primitives@0.2.3-alpha.3` predates `WorkbenchCard`; the
 * running shell ships it, but this package compiles against the published
 * types, so the card is vendored here with the same prop surface.
 */
import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import clsx from 'clsx'
import css from './WorkbenchCard.module.css'

/** Semantic treatment for a workbench availability badge. */
export type WorkbenchCardTone = 'neutral' | 'success' | 'warning' | 'danger' | 'loading'

/** Props for one entry on the Workbenches page. */
export interface WorkbenchCardProps extends Omit<ComponentPropsWithoutRef<'button'>, 'title'> {
  icon?: ReactNode
  title: ReactNode
  description: ReactNode
  meta?: ReactNode
  status?: ReactNode
  /** Origin marker next to the status chip, drawn as an outlined chip. */
  badge?: ReactNode
  tone?: WorkbenchCardTone
}

/**
 * Render the shared workbench entry card with consistent hierarchy and motion.
 * @param props - card content, availability tone, and native button attributes.
 * @returns the workbench button.
 */
export function WorkbenchCard({
  icon,
  title,
  description,
  meta,
  status,
  badge,
  tone = 'neutral',
  className,
  ...rest
}: WorkbenchCardProps): ReactNode {
  return <button type="button" className={clsx(css.card, className)} {...rest}>
    <span className={css.head}>
      {icon === undefined ? null : <span className={css.icon} aria-hidden="true">{icon}</span>}
      <span className={css.titleRow}>
        <span className={css.title}>{title}</span>
        {status === undefined ? null : <span className={clsx(css.status, css[tone])}>{status}</span>}
        {badge === undefined ? null : <span className={css.badge}>{badge}</span>}
      </span>
    </span>
    <span className={css.description}>{description}</span>
    <span className={css.footer}>
      <span className={css.meta}>{meta}</span>
      <span className={css.arrow} aria-hidden="true">›</span>
    </span>
  </button>
}
