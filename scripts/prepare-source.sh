#!/usr/bin/env bash
# 拉取上游游戏源码到 ./game（只取构建需要的三个目录）
#
# 为什么用 sparse checkout：manifest 显示 res 有 182MB / 171 个文件，
# 而 webpack 编译只需要 ere/ 和 yml/（res 是运行时资源，编译不读）。
# 全量 clone 每次多拉 182MB，浪费 CI 时间和流量。
set -euo pipefail

UPSTREAM_REPO="${UPSTREAM_REPO:-https://github.com/Lizabove/era-maou-hotfix.git}"
GAME_DIR="${GAME_DIR:-game}"
SPARSE="${SPARSE:-true}"

echo "==> 拉取上游: $UPSTREAM_REPO"
rm -rf "$GAME_DIR"

if [ "$SPARSE" = "true" ]; then
  git clone --filter=blob:none --no-checkout --depth 1 "$UPSTREAM_REPO" "$GAME_DIR"
  cd "$GAME_DIR"
  # 只拉构建真正需要的：源代码、数据表、res 的 CSV 注册表。
  #
  # 关键洞察：static.json 里的 res 索引**不是**扫图片得来的，而是读
  # res/**/*.csv 这三张注册表（img/background/sound，共 3.7KB）解析出来的。
  # 所以拉 182MB 的图片音频毫无意义 —— 只要那 3 个 csv 就够生成 168 条索引。
  #
  # 用 non-cone 模式才能按 *.csv 过滤；cone 模式只支持目录级。
  git sparse-checkout init --no-cone
  if [ "${RES_FULL:-false}" = "true" ]; then
    # 打包 res 全量包的场合：要真实资源（182MB），不能只要 csv
    git sparse-checkout set \
      '/game/ere/**' \
      '/game/yml/**' \
      '/game/res/**'
  else
    git sparse-checkout set \
      '/game/ere/**' \
      '/game/yml/**' \
      '/game/res/**/*.csv'
  fi
  git checkout
  # 上游把游戏放在 game/ 子目录里，这里拉平到 ./game/{ere,yml,res}
  mv game/ere game/yml game/res . 2>/dev/null || true
  mv update-manifest.json VERSION.txt . 2>/dev/null || true
  rm -rf game
  cd ..
else
  git clone --depth 1 "$UPSTREAM_REPO" "$GAME_DIR"
fi

echo "==> 源码就绪:"
ls "$GAME_DIR"
echo "    ere/ 条目: $(ls "$GAME_DIR/ere" | wc -l)"
echo "    yml/ 条目: $(ls "$GAME_DIR/yml" | wc -l)"
