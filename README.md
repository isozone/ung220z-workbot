# 光猫工作台 (ung220z-workbot)

YijuFang 官方 CosmosBot 工作台：光猫（ONT）凭据提取。单工作台单模块
`ung220z.core`（¥1.01 一次性），`entitlement: yijufang`。

基于 [Hut-hzf/ung220z-tool](https://github.com/Hut-hzf/ung220z-tool)（MIT）
vendored 的 Python 工具链，支持固件家族自动识别与分发：

- **中兴 .gch**（UNG220Z 等）：`telnet.gch` 开 Telnet → `sidbg` 解密配置库
  → Web 超管/普通用户、Telnet 口令、PPPoE、WiFi PSK、root 哈希
- **烽火**：`telnetenable.cgi` → `telecomadmin` 超管口令（需设备 MAC）
- **华为**：ssmp/CtcApp 探测 → 可用账号
- **九联 HSAN**（UNG953H1 等）：`webcmcc` 引擎 DH 会话密钥 → AES 解密回显口令

## 仓库结构

```
packages/
  host/    @isozone/dsh-workbench-ung220z        Host 服务：设备库 + Python 管线 + 凭据库 + agent 工具
  api/     @isozone/dsh-api-ung220z-controller   Typert Remote 命名空间 ung220zWorkbench
  ui/      @isozone/dsh-client-ui-ung220z-workbench  工作台卡片 + 主面板
  bundle/  @isozone/dsh-workbench-ung220z-bundle     dsh.bundle.patch + dsh.workbench manifest
  typert-protocol/                                本地 typert 协议包
vendor/
  workbench-kit/          @deepseek-ai/dsh-workbench-kit（内部包 vendor）
  workbench-entitlement/  @deepseek-ai/dsh-workbench-entitlement（内部包 vendor）
build/                     client bundle 构建预设（__ModuleLoader__ 格式）
```

`packages/host/assets/ung220z-tool/` 是 vendored Python 源码（含本仓库新增的
`--json` 非交互模式：日志走 stderr，stdout 输出单行 JSON 结果）。

## 凭据安全模型

- 提取结果存 Host 侧 `workbench_ung220z` SQLite 域；凭据明文只存在
  `credentials` 表。
- Remote / agent 工具只暴露**不透明引用**（`ref` = credential id）与脱敏
  元数据（kind、掩码用户名、SSID）；密码永不出 Host。
- 明文仅由 `revealCredential` 返回——UI「查看凭据」按钮（带二次确认弹层）
  是唯一调用方，同样受 `ung220z.core` entitlement 门控。
- 设备 Web 密码同样只存 Host 侧，`listDevices` 不返回。

## Agent 工具

Host 在 `tools` registry 注入四个模型可见工具（各自先过 entitlement 校验）：

- `ung220z_devices` — 设备列表（无密码）
- `ung220z_extractions` — 提取记录 + 凭据引用
- `ung220z_extraction` — 单条记录详情
- `ung220z_extract` — 对某设备发起提取

模型只能拿到 `ref` 变量做传递，无法解析明文。

## 运行要求

- CosmosBot（含 workbench-store / plugin-manager 外部 bundle 安装能力）
- Python 3（`python`/`python3`/`py -3`，可用 `UNG220Z_PYTHON` 覆盖）；
  HSAN 引擎另需 `cryptography` 包
- 光猫与本机网络可达（Web 80 / Telnet 23）

工具链预检：`toolchain` Remote / 工作台页头部状态点。

## 开发

```sh
pnpm install
pnpm build        # vendor + host + api(typert) + ui(client bundle)
pnpm typecheck
```

## 分发与上架

**官方上架（管理员）**：

1. 提交本仓库，记录 commit SHA。
2. `dsh workbench publish bundle --dry-run` 预览后正式执行（需要
   `YIJUFANG_ADMIN_TOKEN`），上架 `ung220z` workbench + `ung220z.core` 模块
   （billing 由市场后台配置为 ¥1.01 一次性）。
3. 在 YijuFang `bot_workbench_packages` 添加一行，把 bundle 的安装源
   （`git` + commit SHA + `path: packages/bundle`）登记进
   `GET /api/market/workbench/index.json`；CosmosBot 工作台商店据此列出
   「未安装/可购买」卡片，安装/卸载/升级走 plugin-manager 原语。

**第三方自助上架**：`POST /api/market/workbench/publish`（登录即可，
handler 内校验个人实名）。请求体 `{workbench, modules, packages}`，
upsert 语义与 `dsh workbench publish` 一致：

- `publisher: "yijufang"` 官方位仅管理员/超管（role≥10）可写，其余一律 403；
- 非官方发布者的 `publisher` 归一化为 `user:<id>`，`owner_user_id` 记属主，
  其他用户不能接管或改名；平台存量行（owner=0）同样不可被冒名；
- 第三方模块强制 `free` 定价（price=0），计费由管理员后台再配；
- `packages` 行复用索引格式的严格校验，写入后即进入公开 index.json。

本地开发安装：

```sh
# 在 CosmosBot profile 中
dsh plugin install file:/path/to/ung220z-workbot/packages/bundle
```
