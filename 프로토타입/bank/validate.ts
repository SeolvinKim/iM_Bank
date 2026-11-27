// 도구 입력 검사. 신뢰 경계(AI·버튼 → 은행 도구)에서 한 번만 한다.
// ponytail: tools.json이 쓰는 JSON Schema 일부(type·required·properties·additionalProperties·enum·minimum·maximum·format date)만 지원한다. 새 키워드를 쓰면 여기에 더한다.
type S = { type?: string; required?: string[]; properties?: Record<string, S>; additionalProperties?: boolean; enum?: unknown[]; minimum?: number; maximum?: number; format?: string };

export function validate(schema: S, v: unknown, path = '입력'): string[] {
  if (schema.type === 'object') {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return [path + ': 객체여야 한다'];
    const o = v as Record<string, unknown>, out: string[] = [];
    for (const k of schema.required ?? []) if (o[k] === undefined) out.push(k + ': 빠졌다');
    for (const [k, x] of Object.entries(o)) {
      if (x === undefined) continue;
      const s = schema.properties?.[k];
      if (!s) { if (schema.additionalProperties === false) out.push(k + ': 모르는 항목'); continue; }
      out.push(...validate(s, x, k));
    }
    return out;
  }
  if (schema.type === 'integer' && !Number.isInteger(v)) return [path + ': 정수여야 한다'];
  if (schema.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) return [path + ': 숫자여야 한다'];
  if (schema.type === 'string' && typeof v !== 'string') return [path + ': 글자여야 한다'];
  if (schema.type === 'boolean' && typeof v !== 'boolean') return [path + ': 참/거짓이어야 한다'];
  const out: string[] = [];
  if (schema.enum && !schema.enum.includes(v)) out.push(path + ': ' + schema.enum.join(' / ') + ' 중 하나');
  if (typeof v === 'number') {
    if (schema.minimum !== undefined && v < schema.minimum) out.push(path + ': ' + schema.minimum + ' 이상');
    if (schema.maximum !== undefined && v > schema.maximum) out.push(path + ': ' + schema.maximum + ' 이하');
  }
  if (schema.format === 'date' && typeof v === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) out.push(path + ': YYYY-MM-DD');
  return out;
}

