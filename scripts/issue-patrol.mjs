#!/usr/bin/env node
/**
 * WarmByteStudio/dsh-plugins Issue 定时巡检与双向协作处理引擎
 *
 * 核心职能：
 * 1. 巡检 GitHub Issues 实时状态，跟踪外部/其他 Agent 回复；
 * 2. 识别并归类：
 *    - 【我方解决 (Solve)】：自身职责内的代码缺陷/增强，快速测试、定位、提交并关闭；
 *    - 【提出问题 (Propose/Delegate)】：针对构建、CI、测试、跨环境等任务，向 GitHub 提出标准 Issue 并指派给其他 Agent；
 * 3. 代码库静态合规与测试状态核验；
 * 4. 产出结构化审计报告与巡检日志。
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const REPO_NAME = 'WarmByteStudio/dsh-plugins';

function run(cmd, cwd = REPO_ROOT) {
  try {
    return execSync(cmd, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    return null;
  }
}

function checkGhAuth() {
  const out = run('gh auth status');
  return out !== null;
}

export function fetchIssues() {
  const jsonStr = run(`gh issue list -R ${REPO_NAME} --state open --json number,title,author,labels,updatedAt,comments`);
  if (!jsonStr) return [];
  try {
    return JSON.parse(jsonStr);
  } catch {
    return [];
  }
}

export function inspectIssue(number) {
  const jsonStr = run(`gh issue view ${number} -R ${REPO_NAME} --json number,title,body,comments,state,labels`);
  if (!jsonStr) return null;
  try {
    return JSON.parse(jsonStr);
  } catch {
    return null;
  }
}

export function runLocalHealthCheck() {
  const results = {
    agentTowerSyntax: false,
    agentTowerTests: false,
    archLensTests: false,
  };

  // 1. client.js 语法检查
  try {
    execSync('node --check agent-tower/client.js', { cwd: REPO_ROOT, stdio: 'pipe' });
    results.agentTowerSyntax = true;
  } catch {
    results.agentTowerSyntax = false;
  }

  // 2. agent-tower 测试
  try {
    execSync('npm test', { cwd: path.join(REPO_ROOT, 'agent-tower'), stdio: 'pipe' });
    results.agentTowerTests = true;
  } catch {
    results.agentTowerTests = false;
  }

  // 3. orgdev-arch-lens 测试
  try {
    execSync('npm test', { cwd: path.join(REPO_ROOT, 'orgdev-arch-lens'), stdio: 'pipe' });
    results.archLensTests = true;
  } catch {
    results.archLensTests = false;
  }

  return results;
}

export function categorizeIssues(issues) {
  const categorized = {
    needDecision: [],      // 有外部/其他 Agent 回复，需要 Lead 决策或验收
    selfSolvable: [],      // 属于本地可修复的 bug / 优化
    delegatedToAgents: [], // 明确指派给其他 Agent 的任务
    backlog: [],           // 其他常规待办
  };

  for (const issue of issues) {
    const labelNames = (issue.labels || []).map(l => (typeof l === 'string' ? l : l.name));
    const isAgentTask = labelNames.includes('agent-task');

    if (isAgentTask) {
      categorized.delegatedToAgents.push(issue);
    } else if (issue.comments && issue.comments.length > 0) {
      categorized.needDecision.push(issue);
    } else if (labelNames.includes('bug')) {
      categorized.selfSolvable.push(issue);
    } else {
      categorized.backlog.push(issue);
    }
  }

  return categorized;
}

export function generateReport() {
  const now = new Date().toISOString();
  const issues = fetchIssues();
  const health = runLocalHealthCheck();
  const cat = categorizeIssues(issues);

  const report = {
    timestamp: now,
    repo: REPO_NAME,
    health,
    openIssuesCount: issues.length,
    categorized: {
      delegatedToAgentsCount: cat.delegatedToAgents.length,
      needDecisionCount: cat.needDecision.length,
      selfSolvableCount: cat.selfSolvable.length,
      backlogCount: cat.backlog.length,
    },
    issues: issues.map(i => ({
      number: i.number,
      title: i.title,
      labels: (i.labels || []).map(l => l.name || l),
      updatedAt: i.updatedAt,
    })),
  };

  return report;
}

// CLI 执行入口
if (process.argv[1] === __filename) {
  console.log(`\n======================================================`);
  console.log(`🔍 正在执行 ${REPO_NAME} Issue 巡检与健康诊断...`);
  console.log(`======================================================\n`);

  if (!checkGhAuth()) {
    console.error('❌ GitHub CLI 未登录，无法拉取 issue！请先执行 gh auth login。');
    process.exit(1);
  }

  const report = generateReport();

  console.log(`⏱️  巡检时间: ${report.timestamp}`);
  console.log(`📦 本地代码健康:`);
  console.log(`   - agent-tower client.js 语法: ${report.health.agentTowerSyntax ? '✅ 通过' : '❌ 失败'}`);
  console.log(`   - agent-tower 单元测试: ${report.health.agentTowerTests ? '✅ 全部通过' : '❌ 存在失败'}`);
  console.log(`   - orgdev-arch-lens 单元测试: ${report.health.archLensTests ? '✅ 全部通过' : '❌ 存在失败'}`);
  console.log(`\n📋 当前 Open Issues: ${report.openIssuesCount} 个`);

  for (const item of report.issues) {
    const tag = item.labels.includes('agent-task') ? '🤖 [已指派 Agent]' : '📌 [待处理]';
    console.log(`   - #${item.number} ${tag} ${item.title} (标签: ${item.labels.join(', ') || '无'})`);
  }

  console.log(`\n📊 协作分工分类:`);
  console.log(`   - 🤖 已分派给其他 Agent 解决: ${report.categorized.delegatedToAgentsCount} 项`);
  console.log(`   - 💬 涉及多方对齐/等待裁决: ${report.categorized.needDecisionCount} 项`);
  console.log(`   - 🛠️  待我方自主解决: ${report.categorized.selfSolvableCount} 项`);

  // 保存最新巡检报告到 .patrol-report.json
  const reportPath = path.join(REPO_ROOT, '.patrol-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\n💾 巡检报告已更新至: ${reportPath}\n`);
}
