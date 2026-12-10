#!/usr/bin/env bash
# 清理旧的 res 全量包，只保留最近 KEEP 个版本
#
# 为什么必须做：res 全量包 182MB，一年 12 次就是 2.1GB。
# Release 附件虽然不计入仓库配额，但总量有软限制，攒多了会出问题。
set -euo pipefail

KEEP="${KEEP:-2}"
REPO="${GITHUB_REPOSITORY:?需要 GITHUB_REPOSITORY}"
TOKEN="${GITHUB_TOKEN:?需要 GITHUB_TOKEN}"
API="https://api.github.com/repos/$REPO"

echo "==> 列出所有 release"
mapfile -t tags < <(curl -s -H "Authorization: Bearer $TOKEN" "$API/releases?per_page=100" \
  | python3 -c "import json,sys; [print(r['tag_name']) for r in json.load(sys.stdin)]")

# 按版本号倒序（v1.3.2 > v1.3.1 > v1.3.0 ...）
mapfile -t sorted < <(printf '%s\n' "${tags[@]}" | sort -V -r)

echo "    共 ${#sorted[@]} 个 release，保留最新 $KEEP 个的 res 全量包"

kept=0
for tag in "${sorted[@]}"; do
  kept=$((kept + 1))
  [ "$kept" -le "$KEEP" ] && continue

  # 查该 release 的 res-full 附件
  aid=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/releases/tags/$tag" \
    | python3 -c "
import json,sys
d=json.load(sys.stdin)
for a in d.get('assets',[]):
    if a['name'].startswith('maou-res-full-'):
        print(a['id']); break
" 2>/dev/null || true)

  if [ -n "$aid" ]; then
    curl -s -X DELETE -H "Authorization: Bearer $TOKEN" "$API/releases/assets/$aid" >/dev/null
    echo "    已删除 $tag 的 res 全量包 (asset $aid)"
  fi
done
echo "==> 清理完成"
