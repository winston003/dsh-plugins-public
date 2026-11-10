/**
 * Read-only projection for the legacy Canvas client.
 *
 * Business facts stay in buildState(); this module only places them on view slots.
 * A session enters a floor only through an exact workspace match. Review evidence is
 * explicitly labelled as 4173 archive material and is never presented as a session
 * deliverable.
 */

const ARCHIVE = '4173-review-archive';

function sessionRows(workspace, liveAgents) {
  const active = new Map((liveAgents?.agents || []).map((agent) => [agent.sessionId, agent]));
  return (workspace?.sessionIds || []).map((sessionId) => {
    const agent = active.get(sessionId);
    return {
      sessionId,
      workspaceId: workspace.workspaceId,
      title: `${workspace.title || workspace.workspaceId} · ${String(sessionId).slice(0, 18)}`,
      date: null,
      status: agent ? '活动实例 · 执行状态未知' : '已登记 · 执行状态未知',
      presence: agent ? 'live-instance' : 'registered-only',
      executionStatus: 'unknown',
      avatar: 'dsh',
      provenance: agent ? 'workspaceRegistry+agents' : 'workspaceRegistry',
    };
  });
}

function archiveDocuments(item) {
  return (item.evidence || [])
    .filter((evidence) => evidence.available)
    .map((evidence) => ({
      id: `${item.id}:${evidence.id}`,
      sid: evidence.id,
      name: evidence.label || evidence.id,
      bytes: evidence.bytes || 0,
      size: `${evidence.bytes || 0} B`,
      time: evidence.modifiedAt || null,
      sha256: evidence.sha256 || null,
      summary: `4173 实验评阅档案 · ${item.shortTitle || item.title}`,
      reviewItemId: item.id,
      reviewVersion: item.version,
      provenance: ARCHIVE,
      producedBySessionId: null,
    }));
}

function archiveActivity(items, receipts) {
  const byItem = new Map(items.map((item) => [item.id, item]));
  return receipts
    .filter((receipt) => byItem.has(receipt.itemId))
    .slice(0, 5)
    .map((receipt) => ({
      title: `评阅回执 · ${byItem.get(receipt.itemId).shortTitle || receipt.itemId}`,
      date: receipt.at || null,
      status: receipt.decisionLabel || receipt.decision || '已记录',
      receiptId: receipt.receiptId || receipt.id || null,
      provenance: receipt.origin || ARCHIVE,
    }));
}

export function buildTowerProjection(full) {
  const liveAgents = full.live?.agents || { agents: [] };
  const reviewItems = full.review?.items || [];
  const receipts = full.review?.receipts || [];
  const exactWorkspaceIds = new Set();
  const towers = (full.view?.towers || []).map((tower, towerIndex) => {
    const legacyTowerId = String.fromCharCode(97 + towerIndex);
    const floors = (tower.floors || []).map((floor) => {
      const workspace = floor.registration === 'exact'
        ? (full.live?.registry?.workspaces || []).find((row) => row.workspaceId === floor.workspaceId)
        : null;
      if (workspace) exactWorkspaceIds.add(workspace.workspaceId);
      const sessions = workspace ? sessionRows(workspace, liveAgents) : [];
      const items = reviewItems.filter((item) => item.tower === legacyTowerId && item.floor === floor.index);
      const documents = items.flatMap(archiveDocuments);
      const activity = [
        ...archiveActivity(items, receipts),
        ...sessions.slice(0, 3).map((session) => ({
          title: session.title,
          date: null,
          status: session.status,
          sessionId: session.sessionId,
          provenance: session.provenance,
        })),
      ];
      return { ...floor, sessions, documents, activity };
    });
    const exactFloors = floors.filter((floor) => floor.registration === 'exact').length;
    const status = exactFloors === 0
      ? '未接 · 无精确登记层'
      : exactFloors < floors.length
        ? `部分 · ${exactFloors}/${floors.length} 登记层`
        : `已核验 · ${exactFloors} 登记层`;
    return {
      id: tower.id,
      label: tower.label,
      name: tower.name || tower.id,
      desc: tower.semantic?.split(/[(:]/)[0]?.slice(0, 30) || '',
      status,
      real: exactFloors > 0,
      x: tower.x,
      z: tower.z,
      accent: tower.accent,
      items: floors.length,
      sessions: tower.sessions,
      sessionsNote: '只汇总完整路径精确匹配的登记会话；不按父目录或名称推算',
      files: null,
      path: null,
      floors: floors.map((floor) => floor.name),
      floorMeta: floors,
      overflow: tower.overflow || [],
      overflowNote: tower.overflowNote || '',
    };
  });

  const floorRows = towers.flatMap((tower) => tower.floorMeta);
  const sessions = floorRows.flatMap((floor) => floor.sessions);
  const documents = [...new Map(floorRows.flatMap((floor) => floor.documents).map((doc) => [doc.id, doc])).values()];
  const unassignedSessions = (full.live?.registry?.workspaces || [])
    .filter((workspace) => !exactWorkspaceIds.has(workspace.workspaceId))
    .flatMap((workspace) => sessionRows(workspace, liveAgents));
  const registryStatus = full.live?.registry?.status || 'unknown';

  return {
    generatedAt: full.generatedAt,
    live: full.live?.scope?.configured === true && registryStatus === 'ok',
    liveMode: 'snapshot-on-load',
    source: `打开时快照 · ${full.generatedAt || '时间未知'} · workspaceRegistry + owner view + 4173 评阅档案`,
    towers,
    sessions,
    unassignedSessions,
    documents,
    deliverableCount: documents.length,
    opinionCount: full.review?.receiptCount || 0,
    workerReceiptCount: full.review?.workerLedger?.length || 0,
    deliverablesStatus: ARCHIVE,
    deliverablesNote: '当前材料来自固定 4173 实验评阅档案；不是 session→deliverables 平台产物链。',
    registrySummary: {
      status: registryStatus,
      workspaceCount: full.live?.registry?.count || 0,
      registeredSessionCount: (full.live?.registry?.workspaces || []).reduce((sum, row) => sum + (row.sessionCount || 0), 0),
      assignedSessionCount: sessions.length,
      unassignedSessionCount: unassignedSessions.length,
      overflowCount: towers.reduce((sum, tower) => sum + tower.overflow.length, 0),
    },
  };
}

export { ARCHIVE };
