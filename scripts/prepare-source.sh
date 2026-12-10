#!/usr/bin/env bash
# 拉取上游游戏源码到 ./game
#
# 两件事分开做，各有各的原因：
#
# ① 目录（ere/ yml/ res/）走 git sparse checkout
#    编译只需要 ere/ 和 yml/；static.json 的 res 索引是读 res/**/*.csv
#    这三张注册表（共 3.7KB）解析出来的，不需要那 182MB 图片音频。
#    只有真正要打 res 全量包时才设 RES_FULL=true 拉全部。
#
# ② game/ 根下的单文件走 HTTP（raw.githubusercontent）
#    实测 git sparse-checkout 在 --no-checkout 模式下**匹配不到单个文件**
#    （816 个文件按目录通配才生效），加规则也不下载、事后 add 也不补。
#    直接 curl 最省事，还少一次 blob 请求。
set -euo pipefail

UPSTREAM_REPO="${UPSTREAM_REPO:-https://github.com/Lizabove/era-maou-hotfix.git}"
RAW="${RAW_BASE:-https://raw.githubusercontent.com/Lizabove/era-maou-hotfix/main}"
GAME_DIR="${GAME_DIR:-game}"
SPARSE="${SPARSE:-true}"

echo "==> 拉取上游: $UPSTREAM_REPO"
rm -rf "$GAME_DIR"

if [ "$SPARSE" = "true" ]; then
  git clone --filter=blob:none --no-checkout --depth 1 "$UPSTREAM_REPO" "$GAME_DIR"
  cd "$GAME_DIR"
  # non-cone 模式才能按 *.csv 过滤；cone 模式只支持目录级
  git sparse-checkout init --no-cone
  if [ "${RES_FULL:-false}" = "true" ]; then
    git sparse-checkout set '/game/ere/**' '/game/yml/**' '/game/res/**'
  else
    git sparse-checkout set '/game/ere/**' '/game/yml/**' '/game/res/**/*.csv'
  fi
  git checkout
  # 上游把游戏放在 game/ 子目录，拉平到 ./game/{ere,yml,res}
  mv game/ere game/yml . 2>/dev/null || true
  [ -d game/res ] && mv game/res . 2>/dev/null || true
  cd ..
  rm -rf "$GAME_DIR/game"
else
  git clone --depth 1 "$UPSTREAM_REPO" "$GAME_DIR"
  cd "$GAME_DIR"
  mv game/ere game/yml . 2>/dev/null || true
  [ -d game/res ] && mv game/res . 2>/dev/null || true
  cd ..
fi

# 仓库根目录的单文件：HTTP 直接取。
# 注意路径：update-manifest.json / VERSION.txt 在**仓库根**，不在 game/ 下
# （game/update-manifest.json 是 404，实测过）。
# 上游不发 ere.config.json —— 那是本地打包工程自己加的运行配置，
# 本仓库自带一份（见 templates/ere.config.json）。
for f in update-manifest.json VERSION.txt; do
  curl -sfL --retry 3 --retry-delay 2 "$RAW/$f" -o "$GAME_DIR/$f" \
    || echo "  [警告] 未取到 $f"
done
if [ -f templates/ere.config.json ]; then
  cp templates/ere.config.json "$GAME_DIR/ere.config.json"
fi

echo "==> 源码就绪:"
ls "$GAME_DIR"
echo "    ere/ 条目: $(ls "$GAME_DIR/ere" 2>/dev/null | wc -l)"
echo "    yml/ 条目: $(ls "$GAME_DIR/yml" 2>/dev/null | wc -l)"
echo "    res 体积:  $(du -sh "$GAME_DIR/res" 2>/dev/null | cut -f1)"
[ -f "$GAME_DIR/update-manifest.json" ] || { echo "::error::缺少 update-manifest.json，无法判断版本"; exit 1; }
