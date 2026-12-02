import { describe, expect, it } from 'vitest'

import {
  evaluatePolynomial,
  formatPolynomial,
  parseCurveEquation,
  parsePolynomial,
  polynomialDegree,
  trimPolynomial,
} from '@/math/core'

describe('parsePolynomial', () => {
  it('parses the shapes a person actually types', () => {
    expect(parsePolynomial('x^3 - 4x + 1')).toEqual([1, -4, 0, 1])
    expect(parsePolynomial('x^3+x+1')).toEqual([1, 1, 0, 1])
    expect(parsePolynomial('2x^3')).toEqual([0, 0, 0, 2])
    expect(parsePolynomial('2*x^3')).toEqual([0, 0, 0, 2])
    expect(parsePolynomial('-x')).toEqual([0, -1])
    expect(parsePolynomial('7')).toEqual([7])
    expect(parsePolynomial('  x ^ 2  -  3 ')).toEqual([-3, 0, 1])
  })

  it('accepts unicode superscripts and the unicode minus', () => {
    expect(parsePolynomial('x³ − 4x + 1')).toEqual([1, -4, 0, 1])
    expect(parsePolynomial('x² + x')).toEqual([0, 1, 1])
  })

  it('collects repeated powers rather than dropping them', () => {
    expect(parsePolynomial('x + x')).toEqual([0, 2])
    expect(parsePolynomial('x^3 - x^3 + 1')).toEqual([1])
  })

  it('reports bad input with a usable message', () => {
    expect(() => parsePolynomial('')).toThrow(/empty/)
    expect(() => parsePolynomial('x^')).toThrow(/exponent/)
    expect(() => parsePolynomial('z + 1')).toThrow(/expected a number or "x"/)
    expect(() => parsePolynomial('x +')).toThrow(/ends with/)
    expect(() => parsePolynomial('x 3')).toThrow(/unexpected/)
    expect(() => parsePolynomial('x^999')).toThrow(/too large/)
    expect(() => parsePolynomial('*x')).toThrow(/needs a number/)
  })
})

describe('parseCurveEquation', () => {
  it('takes the right-hand side, with or without the y² label', () => {
    expect(parseCurveEquation('y^2 = x^3 + x + 1')).toEqual([1, 1, 0, 1])
    expect(parseCurveEquation('y² = x³ - x')).toEqual([0, -1, 0, 1])
    expect(parseCurveEquation('x^3 + x + 1')).toEqual([1, 1, 0, 1])
  })

  it('rejects a left-hand side that is not y²', () => {
    expect(() => parseCurveEquation('y = x^3')).toThrow(/must be y²/)
    expect(() => parseCurveEquation('y^3 = x^3')).toThrow(/must be y²/)
    expect(() => parseCurveEquation('= x^3')).toThrow(/must be y²/)
  })
})

describe('polynomial basics', () => {
  it('trims trailing zeros so the degree is unambiguous', () => {
    expect(trimPolynomial([1, 2, 0, 0])).toEqual([1, 2])
    expect(polynomialDegree([1, 2, 0, 0])).toBe(1)
    expect(polynomialDegree([0, 0])).toBe(-1)
  })

  it('evaluates by Horner', () => {
    const f = parsePolynomial('x^3 - 4x + 1')
    for (const x of [-3, -1, 0, 2, 5]) {
      expect(evaluatePolynomial(f, x)).toBe(x ** 3 - 4 * x + 1)
    }
  })

  it('formats back to something parsePolynomial round-trips', () => {
    for (const src of ['x^3 - 4x + 1', '2x^3 + x', '-x^2 + 1', '7', 'x']) {
      const f = parsePolynomial(src)
      expect(parsePolynomial(formatPolynomial(f))).toEqual(f)
    }
    expect(formatPolynomial([1, -4, 0, 1])).toBe('x³ - 4x + 1')
    expect(formatPolynomial([])).toBe('0')
  })
})
