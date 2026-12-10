#!/usr/bin/env bash
# 生成三个加密分发包（密码固定 era）
#
# 分三个包的理由（实测数据）：
#   res  171 文件 / 182.6 MB  ← 占 84%，但实测「只增不改」，很少变动
#   ere  511 文件 /  34.2 MB  ← 每次更新主要变这里，编译后约 23 MB
#   yml  130 文件 /   0.3 MB  ← 数据表，小
#
# 所以：game 包每次发；res 全量包只在 res 变化时发；
#       res 增量包带上新增/修改的文件，日常玩家只下这个（通常几 MB）。
set -euo pipefail

DIST="${DIST:-dist}"
OUT="${OUT:-release}"
VER="${VER:-unknown}"
PASS="${PASS:-era}"

mkdir -p "$OUT"

echo "==> game 包（bundle + config）"
# era.bundle.js / main.bundle.js / static.json 是 webpack 产物
# ere.config.json 来自上游（保证与上游设置一致）
rm -rf build_game && mkdir -p build_game
cp "$DIST"/era.bundle.js "$DIST"/main.bundle.js "$DIST"/static.json build_game/
if [ -f game/ere.config.json ]; then cp game/ere.config.json build_game/; fi
( cd build_game && 7z a -tzip -p"$PASS" -mem=AES256 -mx=5 "../$OUT/maou-game-$VER.zip" ./* >/dev/null )
echo "    -> maou-game-$VER.zip  $(du -h "$OUT/maou-game-$VER.zip" | cut -f1)"

if [ "${SKIP_RES:-false}" = "true" ]; then
  echo "==> res 无变化，跳过全量/增量包"
  exit 0
fi

echo "==> res 全量包"
# ⚠️ 必须是完整的 res（182MB 图片音频），不能是 sparse checkout 只拉的那几个 csv。
# 构建分两套源码：
#   - 编译用：只拉 ere/ yml/ res/*.csv（省 182MB 流量与时间）
#   - 打包 res 用：单独完整下载 res 目录
# 若这里检测到 res 体积异常小，说明没拉全，必须报错而不是发一个废包。
res_bytes=$(du -sb game/res 2>/dev/null | cut -f1 || echo 0)
if [ "$res_bytes" -lt 50000000 ]; then
  echo "::error::game/res 只有 ${res_bytes} 字节，不是完整资源（应约 182MB）"
  echo "   res 全量包会是个废包，已中止。请先用 RES_FULL=true 重新拉取源码。"
  exit 1
fi
( cd game/res && 7z a -tzip -p"$PASS" -mem=AES256 -mx=1 "../../$OUT/maou-res-full-$VER.zip" ./* >/dev/null )
echo "    -> maou-res-full-$VER.zip  $(du -h "$OUT/maou-res-full-$VER.zip" | cut -f1)"

if [ -n "${RES_PATCH_FILES:-}" ] && [ -f "${RES_PATCH_FILES}" ]; then
  echo "==> res 增量包"
  rm -rf build_res_patch && mkdir -p build_res_patch
  # RES_PATCH_FILES 里是相对 game/ 的路径清单，一行一个
  while IFS= read -r rel; do
    [ -z "$rel" ] && continue
    [ -f "game/$rel" ] || continue
    mkdir -p "build_res_patch/$(dirname "$rel")"
    cp "game/$rel" "build_res_patch/$rel"
  done < "$RES_PATCH_FILES"
  ( cd build_res_patch && 7z a -tzip -p"$PASS" -mem=AES256 -mx=5 "../../$OUT/maou-res-patch-$VER.zip" ./* >/dev/null 2>&1 || true )
  if [ -f "$OUT/maou-res-patch-$VER.zip" ]; then
    echo "    -> maou-res-patch-$VER.zip  $(du -h "$OUT/maou-res-patch-$VER.zip" | cut -f1)"
  fi
fi

echo
echo "==> 校验加密（错误密码必须打不开）"
for z in "$OUT"/*.zip; do
  7z t -p"$PASS" "$z" >/dev/null 2>&1 && echo "  OK 用密码可读: $(basename "$z")" || { echo "  FAIL 密码打不开: $z"; exit 1; }
  7z t -pwrong "$z" >/dev/null 2>&1 && { echo "  FAIL 错误密码竟然通过: $z"; exit 1; } || true
done
