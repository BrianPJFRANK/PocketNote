export interface ParsedReceipt {
  amount: number | null
  date: string | null
  merchant: string
}

export function parseReceipt(text: string): ParsedReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  return {
    amount: findAmount(text),
    date: findDate(text),
    merchant: lines.find((line) => line.length >= 2 && !looksLikeMoney(line) && !looksLikeDate(line))?.slice(0, 80) ?? '',
  }
}

export function merchantFromHeader(from: string): string {
  const named = from.match(/^\s*"?([^"<]+?)"?\s*</)
  const value = (named?.[1] ?? from).replace(/"/g, '').trim()
  return value.slice(0, 80)
}

function findAmount(text: string): number | null {
  const found: number[] = []
  const labeled = /(?:HK\$|HKD|港幣|港币|\$|合計|总计|總計|总金额|總金額|金额|金額|Total|Amount)\s*[:：]?\s*([0-9]{1,7}(?:[.,][0-9]{1,2})?)/gi
  for (const match of text.matchAll(labeled)) pushAmount(found, match[1])
  if (!found.length) {
    for (const match of text.matchAll(/\b([0-9]{1,6}\.[0-9]{2})\b/g)) pushAmount(found, match[1])
  }
  if (!found.length) return null
  return Math.max(...found)
}

function pushAmount(found: number[], raw: string | undefined) {
  if (!raw) return
  const value = Number(raw.replace(/,/g, ''))
  if (value > 0 && Number.isFinite(value)) found.push(Math.round(value * 100) / 100)
}

function findDate(text: string): string | null {
  const iso = text.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (iso) return isoDate(iso[1], iso[2], iso[3])
  const dmy = text.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2})\b/)
  if (dmy) return isoDate(dmy[3], dmy[2], dmy[1])
  return null
}

function isoDate(year: string, month: string, day: string): string | null {
  const y = Number(year)
  const m = Number(month)
  const d = Number(day)
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function looksLikeMoney(line: string): boolean {
  return /(?:HK\$|HKD|港幣|港币|\$|合計|總計|金额|金額|Total)/i.test(line) || /^\d+[.,]\d{2}$/.test(line)
}

function looksLikeDate(line: string): boolean {
  return /(20\d{2})[-/.年](\d{1,2})/.test(line) || /\b\d{1,2}[/.]\d{1,2}[/.]20\d{2}\b/.test(line)
}
