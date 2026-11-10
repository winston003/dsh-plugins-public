# 历史实验代码（未接入）

这些片段曾用于一版 React 客户端拼接实验，但当前 `scripts/build-client.mjs` 不读取它们，
它们也不是发布包的输入。保留仅用于对照，不要在这里修生产问题。

当前唯一客户端来源：`bundled-data/index.html`、`bundled-data/styles.css`、
`bundled-data/review.css` 与 `scripts/build-client.mjs`。
生成物：`client.js`（不要手改）。

如果未来决定重新采用这套片段，必须另开迁移任务，统一 registration 枚举、Host API、
Shadow DOM/样式隔离、相机存储与浏览器语义测试后，再替换当前构建链。
