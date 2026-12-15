# UQMR Harness 智能综合研究平台 —— 四页PPT大纲

> 版式建议：每页左文右图（或上文下图），文字精炼为要点，图示承担主要信息量。

---

## 第1页 · 平台定位：一站式智能综合研究平台

**要点**

- 基于 DeepSeek Harness（MIT 开源）构建，Cordis 驱动，**一切皆插件**的可扩展智能体运行时
- 面向 **不确定性量化（UQ）× 多尺度可靠性（MR）** 工作流，桌面端开箱即用
- **UQMRLib 算法库**为求解内核，智能体自主执行全流程，**用户负责校核审批**
- 从文献动态监控到研究问题求解，一个平台闭环完成

**配图：平台分层架构图**（自下而上三层，图中不展开细节）

```mermaid
flowchart TB
    A["科研与工程应用<br/>（基础研究 / 工程问题求解）"] --> B["UQMR Harness 智能综合研究平台<br/>工作区 · 对话区 · 文献库 · 论文监控 + 智能体"]
    B --> C["UQMRLib 算法库（求解内核）<br/>UQMRagent（开发中）"]
    C --> D["Cordis 插件运行时底座<br/>（一切皆插件 · 能力可替换）"]
    style B fill:#e8f1ff,stroke:#3b82f6,stroke-width:2px
    style C fill:#fff7e6,stroke:#f59e0b,stroke-width:2px
```

---

## 第2页 · 四区联动：数据全链贯通

**要点**

- **论文监控**：后台定时扫描 PMLR 全卷（约 349 卷 / 4 万篇），关键词全文检索，新增动态实时掌握
- **文献库**：本地 SQLite + PDF 归档，双轨分类（我的文献 / UQMR 五方向 29 子类）
- **一键发送**：待归档条目携带论文元数据与归档路径，直达对话区成为智能体任务
- **智能体执行**：在工作区对应项目内按子类别归档，全程留痕、可追溯

**配图：四区数据流图**（环状闭环，箭头标注数据内容）

```mermaid
flowchart LR
    W["📄 论文监控<br/>动态发现"] -->|"待归档条目<br/>一键发送"| C["💬 对话区<br/>智能体任务"]
    C -->|"按子类别归档<br/>复现代码入库"| S["🗂 工作区<br/>UQMRLib 项目"]
    S -->|"沉淀复用"| L["📚 文献库<br/>SQLite + PDF"]
    L -->|"检索引用<br/>辅助研究"| W
    style W fill:#fee2e2,stroke:#ef4444
    style C fill:#dbeafe,stroke:#3b82f6
    style S fill:#dcfce7,stroke:#22c55e
    style L fill:#fef3c7,stroke:#f59e0b
```

---

## 第3页 · 全流程智能化：复现的严格确认流程

**要点**

- 五步技能链一键执行：**复现测试 → 标准化开发 → 版权头文档 → 代码审查 → 归档入库**
- **两阶段门控**：智能体先精读论文 PDF、产出复现归档方案 → 用户**审定通过**后方可执行
- 方案任何修改即失效审定，须重新批准——**机器执行，人把关**
- 智能化覆盖全流程，用户角色收敛为**校核 + 审批**

**配图：带人工审批门的流程图**（菱形门放大突出"审定"关卡）

```mermaid
flowchart LR
    A["监测发现论文"] --> B["智能体精读 PDF<br/>产出复现归档方案"]
    B --> C{"👤 用户审定<br/>（方案可编辑）"}
    C -->|"不通过 / 修改<br/>审定失效重来"| B
    C -->|"✔ 通过"| D["发送执行"]
    D --> E["① 复现测试"]
    E --> F["② 算法开发"] --> G["③ 版权头文档"]
    G --> H["④ 代码审查"] --> I["⑤ 归档入库"]
    style C fill:#fff1f2,stroke:#e11d48,stroke-width:3px
    style I fill:#dcfce7,stroke:#22c55e
```

---

## 第4页 · UQMRLib 驱动：迈向 Vibe Research

**要点**

- UQMRLib 五环能力链：**数据预处理分析 → 多尺度建模 → 多尺度可靠性 → 不确定性分析 → 多学科设计优化**
- 单个环节、部分环节或全链自由选用，直击实际工程问题
- **UQMRagent**（开发中）集成平台，以算法库为基础求解能力
- 研究人员立足**动态文献 + 已复现算法**开展研究——**Vibe Research**

**配图：能力链与场景图**（五环链条居中，下托求解底座，上覆应用场景）

```mermaid
flowchart TB
    subgraph APP["应用场景"]
        R["🔬 基础研究"] --- E["⚙️ 工程问题求解"]
    end
    subgraph CHAIN["UQMRLib 五环能力链（可单选 / 部分 / 全链）"]
        direction LR
        C1["数据预处理<br/>分析"] --> C2["多尺度<br/>建模"] --> C3["多尺度<br/>可靠性"] --> C4["不确定性<br/>分析"] --> C5["多学科<br/>设计优化"]
    end
    AGENT["UQMRagent（开发中）<br/>算法库提供基础求解能力"] --> CHAIN
    CHAIN --> APP
    style AGENT fill:#fff7e6,stroke:#f59e0b,stroke-width:2px
    style CHAIN fill:#e8f1ff,stroke:#3b82f6
    style APP fill:#f0fdf4,stroke:#22c55e
```
