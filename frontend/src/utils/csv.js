// Ô bắt đầu bằng các ký tự này bị Excel/Sheets hiểu là công thức (CSV injection).
const FORMULA_START = /^[=+\-@\t\r]/

/** Một ô CSV: chặn công thức bằng dấu ' ở đầu, rồi bọc trong ngoặc kép. */
export function csvCell(value) {
  const text = String(value ?? '')
  const safe = typeof value === 'string' && FORMULA_START.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

export const toCsv = (rows) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
