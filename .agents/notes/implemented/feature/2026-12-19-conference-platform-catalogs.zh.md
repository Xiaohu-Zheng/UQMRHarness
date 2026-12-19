# Agent Note: 会议目录支持全平台与单独选择

Status: implemented

[English](2026-12-19-conference-platform-catalogs.md) | 中文

## Problem

论文监测需要按平台选择会议与研讨会。单独的 CVPR 预设和仅扫描最新一届的方式无法覆盖 CVF 和 OpenReview 的完整目录。

## Decision

来源管理提供 OpenReview、PMLR 和 CVF Open Access 的全量来源。目录支持单独选择系列，依次展示主会、其他赛道和研讨会。新选择读取全部公开届次。CVF 从官方目录发现届次和研讨会菜单，OpenReview 按会议路径读取公开录用论文。已有来源保留历史记录。

目录隐藏独立教程和典礼活动。含义不明确的栏目须有公开论文证据才会显示。核实不可用时，尚未核实的条目保持隐藏。

## Alternatives considered

**仅列出 CVPR。** 这会遗漏 ICCV、WACV、ACCV 和研讨会论文集。

**将全平台选择展开为数千个来源。** 平台来源可以发现新会议，无需重写用户的来源列表。

## Consequences

全平台扫描可能耗时较长并消耗较多网络流量，因此新增全量来源后在后台扫描。公开接口失败和无法解析的旧版页面会报告错误。缺少具体发表日期的论文可供检索，不生成带日期的更新提醒。

## Testing

目录测试覆盖分组、配置往返、全部届次读取和 CVF 页面失败。浏览器测试覆盖来源选择与编辑。
