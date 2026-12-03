/**
 * Model-facing tools for the 光猫工作台 workbench. Every tool authorizes
 * through the YijuFang entitlement before touching the service; the model
 * sees device ids, run status, and opaque credential references — never
 * device passwords or credential plaintext.
 * @module @isozone/dsh-workbench-ung220z/tools
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolArgsError, ToolContextUnavailableError, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type {} from './index.ts'
import {
  Ung220zDeviceId, Ung220zExtractionId,
  type Ung220zCredentialView, type Ung220zExtractionView,
} from './index.ts'

/** Render the validated structured value for the model. */
function render(_args: object, value: object) {
  return [{ type: 'text' as const, text: JSON.stringify(value) }]
}

/** Authorize each call, then hand back the service. */
async function authorize(ctx: Context, exec: ToolRunContext) {
  const entitlement = ctx.get('ung220zWorkbenchEntitlement')
  if (entitlement === undefined) {
    throw new ToolContextUnavailableError('ung220z tools require the workbench entitlement service')
  }
  await entitlement.assertAccess('ung220z.core')
  exec.signal.throwIfAborted()
  const service = ctx.get('ung220zWorkbench')
  if (service === undefined) {
    throw new ToolContextUnavailableError('ung220z tools require the workbench service')
  }
  return service
}

/** Credential refs are the only credential-shaped value a model may see. */
function credentialSummary(cred: Ung220zCredentialView) {
  return {
    ref: cred.ref,
    kind: cred.kind,
    username: cred.username,
    ssid: cred.ssid,
    placeholder: cred.placeholder,
  }
}

function extractionSummary(run: Ung220zExtractionView) {
  return {
    id: run.id,
    deviceId: run.deviceId,
    deviceName: run.deviceName,
    ip: run.ip,
    family: run.family,
    status: run.status,
    ...(run.exitCode === null ? {} : { exitCode: run.exitCode }),
    error: run.error,
    startedAt: run.startedAt,
    ...(run.finishedAt === null ? {} : { finishedAt: run.finishedAt }),
    credentials: run.credentials.map(credentialSummary),
  }
}

const credentialItem = {
  type: 'object', additionalProperties: false,
  properties: {
    ref: { type: 'string', required: true, description: 'Opaque credential reference; the only credential-shaped value.' },
    kind: { type: 'string', required: true },
    username: { type: 'string', required: true, description: 'Masked username; never the password.' },
    ssid: { type: 'string', required: true },
    placeholder: { type: 'boolean', required: true },
  },
} as const

const extractionItem = {
  type: 'object', additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    deviceId: { type: 'string', required: true },
    deviceName: { type: 'string', required: true },
    ip: { type: 'string', required: true },
    family: { type: 'string', required: true },
    status: { type: 'string', enum: ['running', 'succeeded', 'failed'], required: true },
    exitCode: { type: 'number' },
    error: { type: 'string', required: true },
    startedAt: { type: 'string', required: true },
    finishedAt: { type: 'string' },
    credentials: { type: 'array', items: credentialItem, required: true },
  },
} as const

/**
 * Register the ung220z workbench tools; business validation also runs for
 * direct Host callers.
 * @param ctx - Scope with a tools registry.
 */
export function registerUng220zTools(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'ung220z_devices',
    description: 'List ONT (光猫) devices registered in the ung220z workbench: id, name, IP, username hint, and whether a web password is stored. Passwords are never returned.',
    parameters: {},
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          devices: {
            type: 'array', required: true, items: {
              type: 'object', additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                name: { type: 'string', required: true },
                ip: { type: 'string', required: true },
                mac: { type: 'string', required: true },
                username: { type: 'string', required: true },
                hasPassword: { type: 'boolean', required: true },
                createdAt: { type: 'string', required: true },
              },
            },
          },
        },
      },
      render,
    },
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      const service = await authorize(ctx, exec)
      exec.signal.throwIfAborted()
      const devices = await service.listDevices()
      return {
        devices: devices.map(device => ({
          id: device.id, name: device.name, ip: device.ip, mac: device.mac,
          username: device.username, hasPassword: device.hasPassword,
          createdAt: device.createdAt,
        })),
      }
    },
    presentCall: () => ({ card: 'generic', title: 'ONT devices', kind: 'read' }),
  }))

  ctx.tools.register(defineTool({
    name: 'ung220z_extractions',
    description: 'List recent credential-extraction runs from the ung220z workbench, newest first. Each run reports firmware family, status, and the credentials it recovered as opaque refs (kind, masked username, SSID). Credential plaintext is never exposed to the model.',
    parameters: {
      limit: { type: 'number', description: 'Maximum runs to return (default 20, cap 50).' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          runs: { type: 'array', items: extractionItem, required: true },
        },
      },
      render,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const service = await authorize(ctx, exec)
      exec.signal.throwIfAborted()
      const limit = Math.min(Math.max(args.limit ?? 20, 1), 50)
      const runs = await service.listExtractions(limit)
      return { runs: runs.map(extractionSummary) }
    },
    presentCall: () => ({ card: 'generic', title: 'ONT extractions', kind: 'read' }),
  }))

  ctx.tools.register(defineTool({
    name: 'ung220z_extraction',
    description: 'Read one extraction run by id, including its credential references. Refs are opaque variables: pass them to tools that consume credentials; they never resolve to plaintext here.',
    parameters: {
      id: { type: 'string', required: true, description: 'Extraction run id from ung220z_extractions.' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          run: { ...extractionItem, required: true },
        },
      },
      render,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const service = await authorize(ctx, exec)
      exec.signal.throwIfAborted()
      const run = await service.getExtraction(Ung220zExtractionId(args.id))
      if (run === undefined) throw new ToolArgsError([`unknown extraction ${args.id}`])
      return { run: extractionSummary(run) }
    },
    presentCall: args => ({ card: 'generic', title: `ONT extraction ${args.id}`, kind: 'read' }),
  }))

  ctx.tools.register(defineTool({
    name: 'ung220z_extract',
    description: 'Start a credential-extraction run against one registered ONT device. The run executes the vendored ung220z toolchain (firmware auto-detection across ZTE .gch, FiberHome, Huawei, HSAN) and stores recovered credentials as opaque refs. Returns the running extraction record; poll ung220z_extractions for completion.',
    parameters: {
      deviceId: { type: 'string', required: true, description: 'Device id from ung220z_devices.' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          run: { ...extractionItem, required: true },
        },
      },
      render,
    },
    async execute(args, exec) {
      const service = await authorize(ctx, exec)
      exec.signal.throwIfAborted()
      const run = await service.extract(Ung220zDeviceId(args.deviceId))
      return { run: extractionSummary(run) }
    },
    presentCall: args => ({ card: 'generic', title: `Extract ONT ${args.deviceId}`, kind: 'execute' }),
  }))
}
