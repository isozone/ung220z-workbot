/**
 * The 光猫工作台 main panel: ONT device registry, extraction runs, and the
 * credential vault. Plaintext credentials appear only after the explicit
 * gated reveal action; everywhere else refs and masked metadata are shown.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  Ung220zCredentialReveal, Ung220zCredentialView, Ung220zDeviceView,
  Ung220zExtractionView, Ung220zToolchainStatus,
} from '@isozone/dsh-api-ung220z-controller/client'
import css from './Ung220zPage.module.css'

/** Callbacks the apply closure injects into the page entry. */
export interface Ung220zPageInjected {
  readonly toolchain: () => Promise<Ung220zToolchainStatus>
  readonly listDevices: () => Promise<readonly Ung220zDeviceView[]>
  readonly addDevice: (input: {
    readonly name: string; readonly ip: string; readonly mac?: string
    readonly username?: string; readonly password?: string
  }) => Promise<Ung220zDeviceView>
  readonly removeDevice: (id: string) => Promise<boolean>
  readonly extract: (id: string) => Promise<Ung220zExtractionView>
  readonly listExtractions: () => Promise<readonly Ung220zExtractionView[]>
  readonly revealCredential: (ref: string) => Promise<Ung220zCredentialReveal | undefined>
}

export type Ung220zPageProps = PropsRuntime<'main'>
  & PropsLocale<'workbenchUng220z'>
  & InjectFace<Ung220zPageInjected>

interface DeviceDraft {
  name: string; ip: string; mac: string; username: string; password: string
}

const EMPTY_DRAFT: DeviceDraft = { name: '', ip: '', mac: '', username: 'user', password: '' }

function formatTime(iso: string | null): string {
  if (iso === null) return '—'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString()
}

/**
 * Render the workbench page.
 * @param props - slot runtime, locale, and injected Remote callbacks.
 * @returns the page element.
 */
export function Ung220zWorkbenchPage({
  t, toolchain, listDevices, addDevice, removeDevice, extract, listExtractions, revealCredential,
}: Ung220zPageProps): ReactNode {
  const [tool, setTool] = useState<Ung220zToolchainStatus | undefined>()
  const [devices, setDevices] = useState<readonly Ung220zDeviceView[]>([])
  const [extractions, setExtractions] = useState<readonly Ung220zExtractionView[]>([])
  const [draft, setDraft] = useState<DeviceDraft>(EMPTY_DRAFT)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<Record<string, Ung220zCredentialReveal>>({})
  const [confirmRef, setConfirmRef] = useState<string | null>(null)
  const [copied, setCopied] = useState('')
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  const refresh = useCallback(async () => {
    const [toolStatus, deviceList, extractionList] = await Promise.all([
      toolchain().catch(() => undefined),
      listDevices().catch(() => [] as readonly Ung220zDeviceView[]),
      listExtractions().catch(() => [] as readonly Ung220zExtractionView[]),
    ])
    if (toolStatus !== undefined) setTool(toolStatus)
    setDevices(deviceList)
    setExtractions(extractionList)
    return extractionList.some(entry => entry.status === 'running')
  }, [toolchain, listDevices, listExtractions])

  useEffect(() => {
    let active = true
    void refresh().then(running => {
      if (!active || !running) return
      pollRef.current = setInterval(() => {
        void refresh().then(still => {
          if (!still && pollRef.current !== undefined) {
            clearInterval(pollRef.current)
            pollRef.current = undefined
          }
        }).catch(() => undefined)
      }, 3000)
    }).catch(() => undefined)
    return () => {
      active = false
      if (pollRef.current !== undefined) clearInterval(pollRef.current)
    }
  }, [refresh])

  const run = async (key: string, action: () => Promise<unknown>): Promise<void> => {
    setBusy(key)
    setError('')
    try {
      await action()
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  const submitDevice = (): void => {
    void run('add', async () => {
      await addDevice({
        name: draft.name.trim(), ip: draft.ip.trim(),
        mac: draft.mac.trim(), username: draft.username.trim() || 'user',
        password: draft.password,
      })
      setDraft(EMPTY_DRAFT)
    })
  }

  const doReveal = (ref: string): void => {
    void run(`reveal:${ref}`, async () => {
      const value = await revealCredential(ref)
      if (value !== undefined) setRevealed(current => ({ ...current, [ref]: value }))
    })
    setConfirmRef(null)
  }

  const copyText = (text: string): void => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(text)
      setTimeout(() => setCopied(''), 1500)
    }).catch(() => undefined)
  }

  const statusLabel = (status: Ung220zExtractionView['status']): string =>
    status === 'running' ? t('extractionRunning')
      : status === 'succeeded' ? t('extractionSucceeded') : t('extractionFailed')

  return <div className={css.page}>
    <header className={css.header}>
      <h1>{t('pageTitle')}</h1>
      <span className={tool?.ready === true ? css.toolOk : css.toolBad}>
        {tool?.ready === true ? t('toolchainReady') : t('toolchainMissing')}
        {tool?.python !== null && tool?.python !== undefined ? ` · ${t('toolchainPython')} ${tool.python}` : ''}
      </span>
      <button type="button" onClick={() => { void refresh().catch(() => undefined) }}>{t('refresh')}</button>
    </header>
    {error === '' ? null : <p className={css.error}>{error}</p>}

    <section>
      <h2>{t('devicesTitle')}</h2>
      {devices.length === 0 ? <p>{t('devicesEmpty')}</p> : <table className={css.table}>
        <thead>
          <tr>
            <th>{t('deviceName')}</th><th>{t('deviceIp')}</th><th>{t('deviceMac')}</th>
            <th>{t('deviceUser')}</th><th /><th />
          </tr>
        </thead>
        <tbody>
          {devices.map(device => <tr key={device.id}>
            <td>{device.name}</td>
            <td>{device.ip}</td>
            <td>{device.mac === '' ? '—' : device.mac}</td>
            <td>{device.username}{device.hasPassword ? '' : ` (${t('deviceNoPassword')})`}</td>
            <td>
              <button
                type="button"
                disabled={busy !== null || !device.hasPassword}
                onClick={() => { void run(`extract:${device.id}`, () => extract(device.id).then(() => undefined)) }}
              >{t('deviceExtract')}</button>
            </td>
            <td>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => { void run(`del:${device.id}`, async () => { await removeDevice(device.id) }) }}
              >{t('deviceDelete')}</button>
            </td>
          </tr>)}
        </tbody>
      </table>}
      <div className={css.form}>
        <input value={draft.name} placeholder={t('deviceName')} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} />
        <input value={draft.ip} placeholder={t('deviceIp')} onChange={e => setDraft(d => ({ ...d, ip: e.target.value }))} />
        <input value={draft.mac} placeholder={t('deviceMac')} onChange={e => setDraft(d => ({ ...d, mac: e.target.value }))} />
        <input value={draft.username} placeholder={t('deviceUser')} onChange={e => setDraft(d => ({ ...d, username: e.target.value }))} />
        <input type="password" value={draft.password} placeholder={t('devicePassword')} onChange={e => setDraft(d => ({ ...d, password: e.target.value }))} />
        <button
          type="button"
          disabled={busy !== null || draft.name.trim() === '' || draft.ip.trim() === ''}
          onClick={submitDevice}
        >{t('deviceAdd')}</button>
      </div>
    </section>

    <section>
      <h2>{t('extractionsTitle')}</h2>
      {extractions.length === 0 ? <p>{t('extractionsEmpty')}</p> : <ul className={css.runs}>
        {extractions.map(runEntry => <li key={runEntry.id} className={css.run}>
          <button type="button" className={css.runHead} onClick={() => setExpanded(expanded === runEntry.id ? null : runEntry.id)}>
            <span className={runEntry.status === 'succeeded' ? css.stOk : runEntry.status === 'failed' ? css.stBad : css.stRun}>
              {statusLabel(runEntry.status)}
            </span>
            <span>{runEntry.deviceName}</span>
            <span>{runEntry.ip}</span>
            <span>{runEntry.family === '' ? '—' : runEntry.family}</span>
            <span>{formatTime(runEntry.startedAt)}</span>
          </button>
          {expanded === runEntry.id ? <div className={css.runBody}>
            {runEntry.error === '' ? null : <p className={css.error}>{t('extractionError')}: {runEntry.error}</p>}
            {runEntry.logTail === '' ? null : <details>
              <summary>{t('extractionLog')}</summary>
              <pre className={css.log}>{runEntry.logTail}</pre>
            </details>}
            <p className={css.hint}>{t('credRefHint')}</p>
            {runEntry.credentials.length === 0 ? null : <>
              <h3>{t('extractionCredentials')}</h3>
              <table className={css.table}>
                <thead>
                  <tr>
                    <th>{t('credKind')}</th><th>{t('credUser')}</th><th>{t('credSsid')}</th><th />
                  </tr>
                </thead>
                <tbody>
                  {runEntry.credentials.map(cred => <CredentialRow
                    key={cred.ref}
                    cred={cred}
                    revealed={revealed[cred.ref]}
                    busy={busy === `reveal:${cred.ref}`}
                    copied={copied}
                    t={t}
                    onAskReveal={() => setConfirmRef(cred.ref)}
                    onHide={() => setRevealed(current => {
                      const next = { ...current }
                      delete next[cred.ref]
                      return next
                    })}
                    onCopy={copyText}
                  />)}
                </tbody>
              </table>
            </>}
          </div> : null}
        </li>)}
      </ul>}
    </section>

    {confirmRef === null ? null : <div className={css.modal} role="dialog" aria-modal="true">
      <div className={css.modalCard}>
        <h3>{t('revealConfirmTitle')}</h3>
        <p>{t('revealConfirmBody')}</p>
        <div className={css.modalActions}>
          <button type="button" onClick={() => setConfirmRef(null)}>{t('revealConfirmCancel')}</button>
          <button type="button" className={css.danger} onClick={() => doReveal(confirmRef)}>{t('revealConfirmOk')}</button>
        </div>
      </div>
    </div>}
  </div>
}

interface CredentialRowProps {
  readonly cred: Ung220zCredentialView
  readonly revealed: Ung220zCredentialReveal | undefined
  readonly busy: boolean
  readonly copied: string
  readonly t: Ung220zPageProps['t']
  readonly onAskReveal: () => void
  readonly onHide: () => void
  readonly onCopy: (text: string) => void
}

function CredentialRow({ cred, revealed, busy, copied, t, onAskReveal, onHide, onCopy }: CredentialRowProps): ReactNode {
  const shown = revealed ?? { username: cred.username, password: '••••••••', kind: cred.kind, ssid: cred.ssid }
  return <tr>
    <td>{cred.kind}{cred.placeholder ? ` (${t('credPlaceholder')})` : ''}</td>
    <td>
      {shown.username}
      {cred.ssid === '' ? null : <span className={css.sub}>{cred.ssid}</span>}
    </td>
    <td>
      {revealed === undefined ? '••••••••' : (
        <button type="button" onClick={() => onCopy(`${shown.username}\t${shown.password}`)}>
          {shown.password}{copied === `${shown.username}\t${shown.password}` ? ` (${t('copied')})` : ''}
        </button>
      )}
    </td>
    <td>
      {revealed === undefined
        ? <button type="button" disabled={busy} onClick={onAskReveal}>{t('credReveal')}</button>
        : <button type="button" onClick={onHide}>{t('credHide')}</button>}
    </td>
  </tr>
}
