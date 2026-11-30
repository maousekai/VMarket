import { describe, expect, it } from 'vitest'
import { csvCell, toCsv } from './csv'

describe('csvCell', () => {
  it('neutralises text that a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("http://x","bấm")')).toBe('"\'=HYPERLINK(""http://x"",""bấm"")"')
    for (const start of ['+', '-', '@', '\t', '\r']) {
      expect(csvCell(`${start}1+1`)).toBe(`"'${start}1+1"`)
    }
  })

  it('keeps numbers, including negative ones, as plain values', () => {
    expect(csvCell(-12.5)).toBe('"-12.5"')
    expect(csvCell(700000)).toBe('"700000"')
  })

  it('quotes ordinary text and empty cells', () => {
    expect(csvCell('Shop "A", Đà Nẵng')).toBe('"Shop ""A"", Đà Nẵng"')
    expect(csvCell(null)).toBe('""')
  })

  it('joins rows with CRLF', () => {
    expect(toCsv([['a', 1], ['=b']])).toBe('"a","1"\r\n"\'=b"')
  })
})
