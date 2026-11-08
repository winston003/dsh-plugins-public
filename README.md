# dsh-plugins

WarmByteStudio 的 DeepSeek Harness（DSH）插件集合仓库。

| 插件 | 说明 | 版本 |
| --- | --- | --- |
| [orgdev-arch-lens](./orgdev-arch-lens/) | orgdev DEV 架构透镜：只读的全局与角色视角、问题链证据下钻、来源/新鲜度/缺失标注、快照前后对比 | 0.2.0-rc.1（候选） |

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
│   └── docs/evidence/      # 真实浏览器截图（v0.1.1 交付时）
└── README.md
```

## 安装

在 DSH 里用插件管理器安装本地目录或打包产物，详见各插件目录下的 README；本仓库不附带任何凭据，插件默认只读。

## 许可

MIT，见 [LICENSE](./LICENSE)。
