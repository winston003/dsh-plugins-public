# dsh-plugins (Public)

WarmByteStudio 的 DeepSeek Harness（DSH）开源插件集合仓库。

| 插件 | 说明 | 版本 |
| --- | --- | --- |
| [dsh-jev-guard](./dsh-jev-guard/) | Jev 决策守门器：基于 JEV 决策模型的 DSH 原生治理拦截与只读快速放行 | 0.1.0 |
| [dsh-egm](./dsh-egm/) | 大象—金鱼模型（EGM）：9 个设计评审技能，零上下文只读"金鱼"评审 + 五段流水线 | 0.1.0 |

## 安装

在 DSH 里用插件管理器安装本地目录或打包产物，详见各插件目录下的 README；本仓库不附带任何凭据，插件默认只读。

## 许可

MIT，见 [LICENSE](./LICENSE)。

例外：[`dsh-egm/`](./dsh-egm/) 单独采用 **Apache-2.0**，因为它包含来自
[google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model)
的评审者 persona、判据标准与技能正文（上游同为 Apache-2.0）。
许可证随包保留在 `dsh-egm/LICENSE-APACHE-2.0`，改动清单见 `dsh-egm/PROVENANCE.md`。
