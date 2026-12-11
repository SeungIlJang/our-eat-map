// 추천 설정을 서버와 맞추는 규칙(화면·저장과 떼어 두어 따로 검사한다).

/**
 * 서버에서 받은 그룹 목록과 기기에 둔 설정을 합친다.
 * - 기기에서 바꿨지만 아직 못 올린 그룹: 기기 값을 두고 다시 올린다.
 * - 서버에 값이 있는 그룹: 서버 값을 쓴다(다른 기기에서 바꾼 것).
 * - 서버에 값이 없는데 기기에 있는 그룹: 예전에 기기에만 두었던 설정이므로 올린다.
 * - 목록에 없는 그룹(나간 그룹)의 설정은 버린다.
 */
export function pendingAfterSync<T>(
  groups: { id: string; tipPref?: unknown }[],
  local: Record<string, T>,
  dirty: Iterable<string>,
): { prefs: Record<string, T | unknown>; upload: string[] } {
  const waiting = new Set(dirty)
  const prefs: Record<string, T | unknown> = {}
  const upload: string[] = []
  for (const g of groups) {
    const mine = local[g.id]
    if (mine !== undefined && (waiting.has(g.id) || g.tipPref == null)) { prefs[g.id] = mine; upload.push(g.id) }
    else if (g.tipPref != null) prefs[g.id] = g.tipPref
  }
  return { prefs, upload }
}
