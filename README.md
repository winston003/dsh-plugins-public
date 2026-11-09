# dsh-plugins

WarmByteStudio 的 DeepSeek Harness（DSH）插件集合仓库。

| 插件 | 说明 | 版本 |
| --- | --- | --- |
| [orgdev-arch-lens](./orgdev-arch-lens/) | orgdev DEV 架构透镜：以 winston003 为主体的范围台账、权限边界页（门/墙外/规则）、断层视图、假设能力影响推演、角色视角、问题链证据下钻与只读快照对比 | 0.3.0-rc.1（候选） |
| [agent-tower](./agent-tower/) | Agent 大楼 3D 工作台：复刻 4173 交互、Canvas 3D 园区与楼层空间、小人工位、待我决定评阅工作台、昼夜主题、小区地图、视角控制、多租户白名单范围过滤 | 0.1.2 |

## 目录约定

每个插件一个子目录，目录内是可直接安装的 DSH 插件包（含 `package.json` 的 `dsh.bundle.patch` 声明、`cordis.patch.yml`、Host 半 `index.js` 与浏览器半 `client.js`）。

```
dsh-plugins/
├── orgdev-arch-lens/
│   ├── package.json        # dsh.bundle.patch → cordis.patch.yml；dsh.client 声明浏览器半
│   ├── cordis.patch.yml    # 一条 insert 行，把插件挂进 Loader
│   ├── index.js            # Host 半：只读 HTTP 路由 /arch-lens/api
│   ├── client.js           # 浏览器半：侧栏入口与主页面（经典脚本，无打包器）
│   ├── lib/                # 采集、脱敏、快照、纯函数
│   ├── test/               # node --test 单测（模型/快照/采集/Host/Client/UI 契约/证据状态）
│   ├── scripts/            # 权限边界快照构建（文档引用校验 + 生成，--check 漂移检查）
│   └── docs/evidence/      # 真实浏览器截图（v0.1.1 交付时；v0.3 截图待补）
├── agent-tower/
│   ├── package.json        # dsh-plugin-agent-tower 清单
│   ├── cordis.patch.yml    # Loader 插入补丁
│   ├── index.js            # Host 半：/dsh-tower/api/* 真实数据端点
│   ├── client.js           # 浏览器半：3D Canvas 园区、楼层空间、小人工位、评阅工作台
│   ├── host/               # 数据装配、评阅核心引擎、视角与联动逻辑
│   ├── tests/              # 真实页面验证与评阅契约单测
│   └── README.md           # 插件说明文档
└── README.md
```

## 安装

在 DSH 里用插件管理器安装本地目录或打包产物，详见各插件目录下的 README；本仓库不附带任何凭据，插件默认只读。

## 许可

MIT，见 [LICENSE](./LICENSE)。
