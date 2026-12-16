#!/usr/bin/env node
/**
 * 比对上游 update-manifest.json，判断本次需要出哪些包
 *
 * 上游 manifest 已给每个文件的 sha256 + size，连对比都不用自己算。
 * 我们只需要保存上一次构建时的 res 快照（res-state.json），diff 出：
 *   - added / modified → 进增量包
 *   - 任意变化        → 需要重出 res 全量包
 *
 * 输出（供 workflow 读取）：
 *   need_build=true|false      上游版本是否变化
 *   need_res=true|false        res 是否需要重出
 *   version=x.y.z
 *   patch_files=<path>         增量文件清单（临时文件）
 */
const fs = require('fs');

const STATE_FILE = process.env.RES_STATE || 'res-state.json';
const OUT = process.env.GITHUB_OUTPUT;

const manifest = JSON.parse(fs.readFileSync('game/update-manifest.json', 'utf8'));
const remoteRes = {};
for (const [p, v] of Object.entries(manifest.files || {})) {
  if (p.startsWith('res/')) remoteRes[p] = v.sha256;
}

let prev = {};
if (fs.existsSync(STATE_FILE)) {
  try { prev = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).res || {}; } catch (_) {}
}

const changed = [];
for (const [p, sha] of Object.entries(remoteRes)) {
  if (prev[p] !== sha) changed.push(p);
}
const removed = Object.keys(prev).filter((p) => !(p in remoteRes));

const needRes = changed.length > 0 || removed.length > 0;

// 版本判断：上游每次发版都会改 manifest.version
const remoteVer = String(manifest.version);
let prevVer = '';
if (fs.existsSync(STATE_FILE)) {
  try { prevVer = String(JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).version || ''); } catch (_) {}
}
const needBuild = (process.env.FORCE_BUILD === 'true') || (remoteVer !== prevVer);

console.log(`上游版本: ${remoteVer}${manifest.versionName ? ' (' + manifest.versionName + ')' : ''}`);
console.log(`上次版本: ${prevVer || '(无快照)'}`);
console.log(`res 变更: ${changed.length} 个${removed.length ? `，删除 ${removed.length} 个` : ''}`);
if (changed.length && changed.length <= 20) changed.forEach((p) => console.log('  ', p));

// 写增量清单
if (changed.length) fs.writeFileSync('res-changed.txt', changed.join('\n') + '\n');

// 保存新快照（下次构建用）
fs.writeFileSync(STATE_FILE, JSON.stringify({ version: remoteVer, res: remoteRes }, null, 0));

const set = (k, v) => {
  if (OUT) fs.appendFileSync(OUT, `${k}=${v}\n`);
  console.log(`${k}=${v}`);
};
set('need_build', needBuild);
set('need_res', needRes);
set('version', manifest.versionName || remoteVer);
set('changed_count', changed.length);
// 上次构建的版本号（数字），供 render-changelog.cjs 取「两次发布之间」的上游公告。
set('prev_version', prevVer || '');

