# @deepseek-ai/dsh-host-schedule

[English](README.md) | 中文

宿主的定时自动化能力：用户编写的任务按「每 N 分钟」或「每日 HH:MM」节奏，经 API 网关注入全新的 headless 会话。

- 只有两种调度模型——`interval`（分钟 ≥ 5）与 `daily`（本地 `HH:MM`）。没有 cron 语法，客户端表单与宿主调度器天然一致。
- 任务持久化到 `~/.uqmr/schedule.yaml`（可用 `path` 配置覆盖）。损坏文档使挂载大声失败；保存失败只记日志，绝不抛进 RPC 路径。
- 30 秒一次的 unref 扫描把到期任务逐个经网关触发：`session.create` + `session.prompt`（queue 模式）。模型在接受后继续运行；`lastRun` 记录的是触发是否被接受，而非完成与否。
- 错过的触发不补跑：加载时已过期的 due 时间从当前时刻重新起算。网关在触发时动态解析，本行可与 API 网关并排或之后组合。

`schedule.*` RPC 面（list/create/update/remove/setEnabled/runNow）由网关的 schedule 域面向 `@deepseek-ai/dsh-host-apiproxy` 上声明的 `ScheduleCapability` 提供服务；依赖箭头保持单向（本包 → 网关契约）。

## 模型体验

间接，经由它触发的会话：每次触发把任务的 prompt 作为普通用户消息提交进一个全新的 headless 会话，由该组合会话承担这条 prompt 的全部模型可见效果。

#### KV Cache effect

本包为零；它从不组装 provider 请求——每个被触发的会话携带自己的上下文，不在本包的核算之内。

## 已知限制与暂缓事项

- **应用关闭期间的运行不会补跑** —— 调度器位于桌面 runtime 进程内，应用关闭期间错过的到期时间会在下次启动时从当前时刻重算，而不是延迟触发。
- **只有两种调度模型** —— 能力只服务 `interval` 与 `daily`；没有 cron 语法，客户端表单与本调度器因此天然一致。更丰富的节奏属于契约变更，而非调度器变更。
- **上次运行记录的是受理，不是完成** —— 运行条目标记的是网关是否受理了 prompt 提交；模型可能仍在运行。运行的输出保存在被触发会话的历史里。
