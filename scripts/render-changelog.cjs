#!/usr/bin/env node
/**
 * 生成「两次发布之间，原作者改了什么」的发布说明。
 *
 * 数据来源：上游 update-manifest.json 的 changelogHistory[]（作者自己维护的
 * 版本公告，含 versionName / date / title / items）。我们只做两件事：
 *   1. 用「上次构建的版本」到「本次版本」之间的所有版本记录，按新→旧排好；
 *   2. 渲染成 Release body 里的 Markdown 片段。
 *
 * 上次版本取自 res-state.json（detect-changes.cjs 会在本脚本前把它更新成本次版本，
 * 所以这里用 PREV_VERSION 环境变量传入的旧值）；没有旧值（首次构建）时只展示本次版本。
 *
 * 输出：
 *   - changelog.md        供 Release body 引用
 *   - GITHUB_OUTPUT 里的 changelog_file=changelog.md
 *
 * 环境变量：
 *   PREV_VERSION  上一次发布的版本号（数字，如 1004002）；空 = 首次构建
 *   VER           本次版本号（展示用，优先取 manifest.versionName）
 */
const fs = require('fs');

const manifest = JSON.parse(fs.readFileSync('game/update-manifest.json', 'utf8'));
const history = Array.isArray(manifest.changelogHistory) ? manifest.changelogHistory.slice() : [];
const curVersion = Number(manifest.version) || 0;
const curName = manifest.versionName || String(curVersion);
const prevVersion = Number(process.env.PREV_VERSION || 0) || 0;

// 新→旧
history.sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0));

let picked = history.filter((h) => {
  const v = Number(h.version) || 0;
  // 区间：(prev, cur]。首次构建（prev=0）只取本次这一条。
  if (prevVersion > 0) return v > prevVersion && v <= curVersion;
  return v === curVersion;
});
if (picked.length === 0) {
  // 兜底：manifest 自带的 notes 就是本次版本的公告
  if (manifest.notes) {
    picked = [
      {
        version: curVersion,
        versionName: curName,
        date: (manifest.publishedAt || '').slice(0, 10),
        title: '',
        items: String(manifest.notes).split(/\n+/).filter(Boolean),
      },
    ];
  }
}

const lines = [];
lines.push('## 原作者改动（本次发布包含）');
lines.push('');
if (prevVersion > 0 && picked.length > 1) {
  lines.push(`从 ${prevVersion} 至今共 ${picked.length} 个上游版本：`);
  lines.push('');
}
if (picked.length === 0) {
  lines.push('（上游 manifest 未提供本次版本的改动说明）');
} else {
  for (const h of picked) {
    const name = h.versionName || String(h.version);
    const date = h.date ? `（${h.date}）` : '';
    lines.push(`### v${name}${date}${h.title ? ' — ' + h.title : ''}`);
    lines.push('');
    for (const it of h.items || []) {
      // 作者条目本身就是 Markdown 片段（常带 ** 与列表语义），逐条加分号列表
      lines.push(`- ${String(it).trim()}`);
    }
    lines.push('');
  }
}
const md = lines.join('\n').trim() + '\n';
fs.writeFileSync('changelog.md', md, 'utf8');

// 用模板拼出完整 Release body（模板里 {{CHANGELOG}} 是插入点）
let body = md;
try {
  const tpl = fs.readFileSync('templates/release-body.md', 'utf8');
  body = tpl.replace('{{CHANGELOG}}', md);
} catch (_) {
  // 没有模板时退化成只有改动说明
}
fs.writeFileSync('release-body.md', body, 'utf8');

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changelog_file=changelog.md\n');
  fs.appendFileSync(process.env.GITHUB_OUTPUT, 'release_body=release-body.md\n');
}
console.log(md);
console.log(`已写入 changelog.md（${picked.length} 个版本）与 release-body.md`);
