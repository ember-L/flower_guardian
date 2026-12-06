# 📚 Docs - 项目文档

护花使者项目文档集合，包含设计文档、实施计划和技术指南。

## 📁 目录结构

```
docs/
├── plans/                    # 📋 规划与实施文档
│   ├── 2025-03-10-*.md    # 历史文档
│   └── 2026-03-12-*.md    # 最新文档
├── ALERTING.md             # 预警机制说明
├── WINDOWS_GPU_TRAINING.md # Windows GPU 训练指南
└── README.md               # 本文件
```

## 📋 文档列表

### 最新文档 (2026-03)

| 文档 | 描述 |
|------|------|
| [新手推荐页面设计](./plans/2026-03-12-recommendation-screen-design.md) | 新手推荐与植物百科功能设计 |
| [新手推荐实施计划](./plans/2026-03-12-recommendation-implementation.md) | 详细实施步骤 |
| [CV模型使用指南](../cv-model-usage-guide.md) | YOLO模型训练与部署 |

### 历史文档 (2025-03)

| 文档 | 描述 |
|------|------|
| UI Kitten 迁移计划 | 框架迁移规划 |
| 双YOLO模型设计 | AI识别架构 |
| 管理员Web端设计 | 后台功能设计 |

## 🔧 技术文档

### 核心文档

- 📖 **README.md** - 项目主文档
- 🏗️ **[ARCHITECTURE_STYLE.md](./ARCHITECTURE_STYLE.md)** - 架构与代码风格文档（四端分层、约定、优劣与演进路径）
- 🚨 **[ALERTING.md](./ALERTING.md)** - 预警机制说明（短期/长期判定、各传感器阈值、三条推送通道）
- 🎨 **design.md** - 设计文档
- 🤖 **cv-model-usage-guide.md** - CV模型使用指南
- 🐳 **docker-compose.yml** - Docker 部署配置

## 📝 贡献指南

欢迎提交文档改进建议！请确保文档：
- ✅ 内容准确完整
- ✅ 格式规范统一
- ✅ 代码示例可运行

---

<p align="center">
  📚 护花使者项目文档
</p>
