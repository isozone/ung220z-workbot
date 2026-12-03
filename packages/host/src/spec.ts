/**
 * Durable schemas for the Ung220z workbench domain: registered ONT devices,
 * extraction runs, and the credentials each run recovered. Credential rows
 * are the opaque references the Remote surface hands out; plaintext values
 * never leave the Host except through the gated reveal path.
 * @module @isozone/dsh-workbench-ung220z/spec
 */

import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { Branded } from '@deepseek-ai/dsh-brand'

/** Opaque device id; the storage medium keeps its string representation. */
export type Ung220zDeviceId = Branded<'Ung220zDeviceId'>

/** Opaque extraction run id. */
export type Ung220zExtractionId = Branded<'Ung220zExtractionId'>

/** Opaque credential reference; this id IS the agent-facing variable. */
export type Ung220zCredentialRef = Branded<'Ung220zCredentialRef'>

const timestamp = z.string()

/** Caller-writable device fields; the web password stays Host-side. */
export const deviceInput = z.object({
  name: z.string().trim().min(1).max(80),
  ip: z.string().trim().min(1).max(64),
  mac: z.string().trim().max(32).default(''),
  username: z.string().trim().max(64).default('user'),
  password: z.string().max(200).default(''),
})

/** Stored device record: input fields plus lifecycle timestamps. */
export const deviceRecord = deviceInput.extend({
  createdAt: timestamp,
  updatedAt: timestamp,
})
export type Ung220zDeviceInput = z.input<typeof deviceInput>
export type Ung220zDeviceRecord = z.infer<typeof deviceRecord>

/** Lifecycle of one extraction run. */
export const extractionStatus = z.enum(['running', 'succeeded', 'failed'])
export type Ung220zExtractionStatus = z.infer<typeof extractionStatus>

/** Stored extraction run record. */
export const extractionRecord = z.object({
  deviceId: z.string(),
  ip: z.string(),
  family: z.string().default(''),
  status: extractionStatus,
  exitCode: z.number().int().nullable().default(null),
  error: z.string().max(2000).default(''),
  /** Trailing slice of the tool's stderr log, for diagnosis. */
  logTail: z.string().max(8000).default(''),
  startedAt: timestamp,
  finishedAt: timestamp.nullable().default(null),
})
export type Ung220zExtractionRecord = z.infer<typeof extractionRecord>

/** Credential kinds the vendored tool can report. */
export const credentialKind = z.enum([
  'admin', 'web_admin', 'web_user', 'account', 'telnet', 'pppoe', 'root', 'wifi',
])
export type Ung220zCredentialKind = z.infer<typeof credentialKind>

/**
 * Stored credential: plaintext password lives only in this Host-side row.
 * The Remote surface exposes `id` as an opaque ref plus masked metadata.
 */
export const credentialRecord = z.object({
  extractionId: z.string(),
  deviceId: z.string(),
  kind: credentialKind,
  username: z.string().max(200).default(''),
  password: z.string().max(500).default(''),
  ssid: z.string().max(120).default(''),
  placeholder: z.boolean().default(false),
  createdAt: timestamp,
})
export type Ung220zCredentialRecord = z.infer<typeof credentialRecord>

/** The workbench's durable domain declaration. */
export const ung220zDomainSpec = defineDomain({
  name: 'workbench_ung220z',
  version: 1,
  tables: {
    devices: domainTable<Ung220zDeviceId, Ung220zDeviceRecord>(deviceRecord),
    extractions: domainTable<Ung220zExtractionId, Ung220zExtractionRecord>(extractionRecord),
    credentials: domainTable<Ung220zCredentialRef, Ung220zCredentialRecord>(credentialRecord),
  },
})
