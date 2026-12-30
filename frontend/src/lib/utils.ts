import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-IN').format(Math.round(n))
}

export function formatINR(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n)
}

/**
 * Produce concise, guaranteed-unique axis labels for charts (never duplicating
 * "West", "East", "Sri", "Bengaluru", "Puri", etc. across distinct places).
 */
export function makeUniqueChartLabels(names: string[], maxLen = 15): string[] {
  const clean = (raw: string): string => {
    const stripped = raw
      .replaceAll('(Demo)', '')
      .replace(/\b(Cyclone Relief Center|Higher Secondary School Shelter|Relief Hub|Relief Center|School Shelter|Community Hall|Town Hall|Town Ward|Revenue Circle|Coast Ward|Estuary Sector|Beach Ward|Port Ward|Harbor Ward)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
    const base = stripped || raw.trim()
    return base.length > maxLen ? `${base.slice(0, maxLen - 1).trimEnd()}…` : base
  }

  const bases = names.map((n, i) => {
    const b = clean(n)
    if (b) return b
    return `Item ${i + 1}`
  })

  // Count collisions and disambiguate with short context or index suffix
  const counts = new Map<string, number>()
  for (const b of bases) counts.set(b, (counts.get(b) ?? 0) + 1)

  const seen = new Map<string, number>()
  return bases.map((b, i) => {
    if ((counts.get(b) ?? 0) <= 1) return b
    const raw = names[i]
    let tag = ''
    if (/Relief Center/i.test(raw)) tag = 'R'
    else if (/School Shelter/i.test(raw)) tag = 'S'
    else if (/Town Ward/i.test(raw)) tag = 'TW'
    else if (/Revenue Circle/i.test(raw)) tag = 'RC'
    else if (/Coast Ward/i.test(raw)) tag = 'CW'
    else if (/Estuary Sector/i.test(raw)) tag = 'ES'
    const n = (seen.get(b) ?? 0) + 1
    seen.set(b, n)
    return tag ? `${b} (${tag})` : `${b} #${n}`
  })
}

/**
 * Reliable cross-browser Blob download helper (CSV / JSON / text).
 * Appends anchor to DOM and defers URL revocation so Chrome/Edge/Safari never cancel downloads.
 */
export function downloadBlobFile(filename: string, content: string, mimeType: string): void {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, '-')
  const payload = mimeType.includes('csv') ? `\uFEFF${content}` : content
  const blob = new Blob([payload], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = safeName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  window.setTimeout(() => {
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }, 1500)
}

export function csvCell(value: string | number | boolean | null | undefined): string {
  const text = String(value ?? '')
  return `"${text.replaceAll('"', '""')}"`
}
