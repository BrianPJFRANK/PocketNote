import type { Named } from '../domain/types.ts'

export function displayName(item: Named, t: (key: string) => string): string {
  if (item.customName) return item.customName
  if (item.nameKey) return t(item.nameKey)
  return ''
}

const tagPalette = ['#0EA5E9', '#F97316', '#22C55E', '#A855F7', '#E11D48', '#0891B2', '#CA8A04', '#4F46E5', '#14B8A6', '#FB7185']

export function tagColor(name: string): string {
  let hash = 0
  for (const char of name) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return tagPalette[hash % tagPalette.length]
}
