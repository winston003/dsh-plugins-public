/**
 * 写盘护栏：确认账本目录不是被链接替换的目录。
 *
 * 只在真实威胁上失败——目录本身是指向别处的符号链接，或被非目录占用。
 * 不能写成 `realpath(dir) !== dir`：macOS 的 /var 本身就是 /private/var 的链接，
 * os.tmpdir()、以及不少机器上的 $HOME 都走链接路径，那样会把安全目录误判成攻击，
 * 让整个数据面在正常环境里直接写不进去。
 */
export async function assertWritableStoreDir(dataRoot, fsPromises, pathModule) {
  const resolved = pathModule.resolve(dataRoot);
  await fsPromises.mkdir(resolved, { recursive: true, mode: 0o700 });
  const stat = await fsPromises.lstat(resolved);
  if (stat.isSymbolicLink()) throw new Error('数据目录被链接替换，拒绝写入');
  if (!stat.isDirectory()) throw new Error('数据目录被非目录占用，拒绝写入');
  return resolved;
}

export function assertScopeConfigured(allowedRoots) {
  if (!Array.isArray(allowedRoots) || allowedRoots.length === 0) {
    throw Object.assign(new Error('未配置 Agent 大楼数据授权范围'), {
      code: 'scope_unconfigured',
      status: 403,
    });
  }
}

export function assertFollowupChannel(configuredToken, suppliedToken, timingSafeEqual) {
  if (!configuredToken) {
    throw Object.assign(new Error('未配置独立助理回执通道'), {
      code: 'followup_channel_unconfigured',
      status: 503,
    });
  }
  if (!timingSafeEqual(String(suppliedToken || ''), configuredToken)) {
    throw Object.assign(new Error('助理回执通道凭据无效'), {
      code: 'followup_token_refused',
      status: 403,
    });
  }
}
