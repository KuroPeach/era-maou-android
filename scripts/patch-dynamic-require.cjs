#!/usr/bin/env node
/**
 * 修复动态 require 导致模块漏编进 bundle（已知致命坑）
 *
 * 背景：webpack 只认**字面量** require。上游源码里有 3 处用拼接路径做惰性
 * 加载，PC 端 Electron 能动态加载所以没事，但打进安卓 bundle 后这些模块
 * 根本没被收集 —— 玩家会在跑到对应功能时崩（例如「调教结束报
 * Cannot find module '#/event/daily-milestone-scenes'」）。
 *
 * 上游 1.2.2 时就是这 3 处（共 53 个模块），1.3.2 依然是这 3 处，位置未变。
 * 打包时会报 3 个 `Critical dependency: the request of a dependency is an
 * expression` 警告 —— **必须当成 error 看待**。
 *
 * 修法：保留惰性加载（避免顶层循环依赖），但把路径改成
 * 「字典 + 字面量 require」。按《maou改动资料》记录的既有范式。
 *
 * 本脚本每次构建自动运行，**不改上游仓库**，只在本地工作副本上打补丁。
 * 幂等：已打过就跳过。
 */
const fs = require('fs');
const path = require('path');

const GAME_DIR = process.env.GAME_DIR || 'game';
const ERE = path.join(GAME_DIR, 'ere');

const DAILY_MODULES = [
  'event/daily-campaign-bosses-castle',
  'event/daily-club-castle',
  'event/daily-diamond-castle',
  'event/daily-fia-castle',
  'event/daily-garde-castle',
  'event/daily-group-bonds',
  'event/daily-heart-castle',
  'event/daily-interactive-juels',
  'event/daily-kuixiluo-castle',
  'event/daily-lily-castle',
  'event/daily-living-scenes',
  'event/daily-lulum-castle',
  'event/daily-mao-castle',
  'event/daily-milestone-scenes',
  'event/daily-pregnancy-scenes',
  'event/daily-princeth-castle',
  'event/daily-qiong-castle',
  'event/daily-spade-castle',
];

const PROVIDER_MODULES = [
  'chara/chara-make', 'chara/chara-name', 'chara/look',
  'chara/maou-sovereign-talent', 'data/pushdown-lines',
  'event/event-aftertrain', 'event/event-ending', 'invasion/invasion-bait',
  'kojo/kojo-k905-lulum', 'page/page-atelier', 'page/page-chara-info-show',
  'page/page-main-menu', 'system/stronghold/sale', 'system/stronghold/sell-maturo',
  'system/train/com-bath', 'system/train/com-caress', 'system/train/com-sm',
  'system/train/juel-check',
  'dungeon/dungeon', 'dungeon/dungeon-battle', 'event/event-execution-common',
  'system/achievement-bus', 'system/atelier-homestead',
  'system/campaign-roguelike', 'system/guide-main', 'system/quest-bus',
];

const UNEQUIP_MODULES = [
  '#/kojo/unequip/unequip-batch-1', '#/kojo/unequip/unequip-batch-2',
  '#/kojo/unequip/unequip-batch-3', '#/kojo/unequip/unequip-batch-4',
  '#/kojo/unequip/unequip-batch-5', '#/kojo/unequip/unequip-batch-6a',
  '#/kojo/unequip/unequip-batch-6b', '#/kojo/unequip/unequip-batch-7',
  '#/kojo/unequip/unequip-batch-8',
];

function dict(name, mods, quote = "'") {
  const lines = mods.map((m) => `  '${m}': () => require(${quote}${m.startsWith('#') ? m.slice(2) : m.startsWith('#/') ? m.slice(2) : m}${quote}),`);
  return `const ${name} = {\n${lines.join('\n')}\n};`;
}

let patched = 0, skipped = 0;

function fix(file, marker, fn) {
  const p = path.join(ERE, file);
  if (!fs.existsSync(p)) { console.log(`  [跳过] ${file} 不存在`); skipped++; return; }
  const src = fs.readFileSync(p, 'utf8');
  if (src.includes(marker)) { console.log(`  [已修] ${file}`); skipped++; return; }
  const out = fn(src);
  if (out === src) { console.log(`  [警告] ${file} 未匹配到目标模式，可能上游已改动`); skipped++; return; }
  fs.writeFileSync(p, out);
  console.log(`  [修复] ${file}`);
  patched++;
}

// ① daily-scenes.js: require(prefix + mod) → 字典
fix('event/daily-scenes.js', 'STATIC_DAILY_MODULES', (src) => {
  const body = DAILY_MODULES.map((m) => `  '${m}': () => require('#/${m}'),`).join('\n');
  const d = `const STATIC_DAILY_MODULES = {\n${body}\n};`;
  // 只替换动态调用那一行，字典在下面统一插一次（避免重复插入）
  let out = src.replace(/require\(prefix \+ mod\);/, 'STATIC_DAILY_MODULES[mod]?.();');
  if (out === src) return src;
  // 插到第一个函数/register 之前；用 replace 只作用一次
  const anchor = /^(function register|const register|function run_|let register)/m;
  if (!anchor.test(out)) return src;
  return out.replace(anchor, (m) => `${d}\n\n${m}`);
});

// ② event-bus-lite.js: require(prefix + rel_path) → 字典
fix('system/event-bus-lite.js', 'STATIC_PROVIDER_MODULES', (src) => {
  const body = PROVIDER_MODULES.map((m) => `  '${m}': () => require('#/${m}'),`).join('\n');
  const d = `const STATIC_PROVIDER_MODULES = {\n${body}\n};`;
  let out = src.replace(
    /const prefix = '#\/';\s*\n\s*require\(prefix \+ rel_path\);/,
    'STATIC_PROVIDER_MODULES[rel_path]?.();',
  );
  if (out === src) return src;
  const at = out.indexOf('const EXACT_PROVIDER_MAP');
  return at > 0 ? out.slice(0, at) + d + '\n\n' + out.slice(at) : src;
});

// ③ kojo/unequip/index.js: require(modPath) → 字典
fix('kojo/unequip/index.js', 'STATIC_BATCH_LOADERS', (src) => {
  const body = UNEQUIP_MODULES.map((m) => `  '${m}': () => require('${m}'),`).join('\n');
  const d = `const STATIC_BATCH_LOADERS = {\n${body}\n};`;
  let out = src.replace(/const mod = require\(modPath\);/, 'const mod = STATIC_BATCH_LOADERS[modPath]?.();');
  if (out === src) return src;
  const at = out.indexOf('const BATCH_MODULES');
  return at > 0 ? out.slice(0, at) + d + '\n\n' + out.slice(at) : src;
});

console.log(`\n动态 require 修复：${patched} 处已修，${skipped} 处跳过`);
if (patched === 0 && skipped < 3) {
  console.error('⚠️  没有修复也没有全部跳过 —— 上游可能改了这些文件，请人工检查！');
  process.exit(1);
}
