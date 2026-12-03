/**
 * 光猫工作台 workbench dictionaries; client copy is locale-owned.
 * @module @isozone/dsh-client-ui-ung220z-workbench/locales
 */

/** Simplified Chinese copy. */
export const zh = {
  panel: '光猫工作台',
  cardDesc: '提取光猫（ONT）Web/Telnet/PPPoE/WiFi 凭据，支持中兴、烽火、华为、九联多厂商。',
  badgeSelfDeveloped: '自开发',
  cardOpen: '打开',
  pageTitle: '光猫工作台',

  toolchainReady: '工具链就绪',
  toolchainMissing: '工具链未就绪',
  toolchainPython: 'Python',
  refresh: '刷新',

  devicesTitle: '设备',
  devicesEmpty: '尚未登记设备',
  deviceName: '名称',
  deviceIp: '地址',
  deviceMac: 'MAC（烽火必填）',
  deviceUser: '用户名',
  devicePassword: '密码',
  deviceAdd: '添加设备',
  deviceDelete: '删除',
  deviceExtract: '提取凭据',
  deviceNoPassword: '未设置密码',

  extractionsTitle: '提取记录',
  extractionsEmpty: '暂无提取记录',
  extractionRunning: '提取中…',
  extractionSucceeded: '成功',
  extractionFailed: '失败',
  extractionStarted: '开始时间',
  extractionFamily: '固件家族',
  extractionError: '错误',
  extractionLog: '日志',
  extractionCredentials: '提取到的凭据',

  credKind: '类型',
  credUser: '账号',
  credSsid: 'SSID',
  credPlaceholder: '出厂占位',
  credReveal: '查看凭据',
  credHide: '隐藏',
  credCopy: '复制',
  credRevealed: '明文凭据',
  credRefHint: '凭据以不透明引用标识；Agent 只能拿到引用，无法读取明文。',
  revealConfirmTitle: '查看明文凭据',
  revealConfirmBody: '明文凭据仅应在你确认需要时查看，并注意保管。是否继续？',
  revealConfirmOk: '查看',
  revealConfirmCancel: '取消',
  copied: '已复制',
} as const

/** English copy. */
export const en = {
  panel: 'ONT Workbench',
  cardDesc: 'Extract ONT web/Telnet/PPPoE/WiFi credentials across ZTE, FiberHome, Huawei and HSAN firmwares.',
  badgeSelfDeveloped: 'Self-developed',
  cardOpen: 'Open',
  pageTitle: 'ONT Workbench',

  toolchainReady: 'Toolchain ready',
  toolchainMissing: 'Toolchain not ready',
  toolchainPython: 'Python',
  refresh: 'Refresh',

  devicesTitle: 'Devices',
  devicesEmpty: 'No devices registered',
  deviceName: 'Name',
  deviceIp: 'Address',
  deviceMac: 'MAC (FiberHome)',
  deviceUser: 'Username',
  devicePassword: 'Password',
  deviceAdd: 'Add device',
  deviceDelete: 'Delete',
  deviceExtract: 'Extract',
  deviceNoPassword: 'No password',

  extractionsTitle: 'Extractions',
  extractionsEmpty: 'No extractions yet',
  extractionRunning: 'Running…',
  extractionSucceeded: 'Succeeded',
  extractionFailed: 'Failed',
  extractionStarted: 'Started',
  extractionFamily: 'Firmware',
  extractionError: 'Error',
  extractionLog: 'Log',
  extractionCredentials: 'Recovered credentials',

  credKind: 'Kind',
  credUser: 'Account',
  credSsid: 'SSID',
  credPlaceholder: 'Factory default',
  credReveal: 'Reveal',
  credHide: 'Hide',
  credCopy: 'Copy',
  credRevealed: 'Plaintext credential',
  credRefHint: 'Credentials are exposed as opaque references; agents only ever see references, never plaintext.',
  revealConfirmTitle: 'Reveal plaintext credential',
  revealConfirmBody: 'Plaintext credentials should only be viewed when needed and kept safe. Continue?',
  revealConfirmOk: 'Reveal',
  revealConfirmCancel: 'Cancel',
  copied: 'Copied',
} as const

export type Ung220zLocaleKey = keyof typeof zh
