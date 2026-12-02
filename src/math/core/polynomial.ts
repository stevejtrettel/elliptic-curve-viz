/**
 * Integer polynomials in one variable, plus a parser for TYPED input — the
 * demos let you write an equation by hand, so the string "x^3 - 4x + 1" has to
 * become coefficients without `eval` and with errors a human can act on.
 *
 * Representation: coefficients low degree first, `f[i]` = coefficient of xⁱ.
 * Trailing zeros are trimmed, so `polynomialDegree` is just `length - 1` and
 * the zero polynomial is `[]` (degree −1).
 */

/** Coefficients low degree first: f[i] is the coefficient of xⁱ. */
export type Polynomial = number[]

/** Largest exponent a parsed term may carry — a guard against `x^999999`. */
const MAX_EXPONENT = 64

/** Drop trailing zero coefficients so the degree is unambiguous. */
export function trimPolynomial(f: Polynomial): Polynomial {
  let n = f.length
  while (n > 0 && f[n - 1] === 0) n--
  return f.slice(0, n)
}

/** Degree of f; the zero polynomial has degree −1. */
export function polynomialDegree(f: Polynomial): number {
  return trimPolynomial(f).length - 1
}

/** Evaluate f at x by Horner's rule (ordinary arithmetic — no reduction). */
export function evaluatePolynomial(f: Polynomial, x: number): number {
  let acc = 0
  for (let i = f.length - 1; i >= 0; i--) acc = acc * x + f[i]!
  return acc
}

const SUPERSCRIPTS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']

/** Exponent as unicode superscript digits: 12 → "¹²". */
function superscript(n: number): string {
  return String(n)
    .split('')
    .map((d) => SUPERSCRIPTS[Number(d)]!)
    .join('')
}

/**
 * Human-readable form, high degree first: [1, -4, 0, 1] → "x³ - 4x + 1".
 * Round-trips through parsePolynomial.
 */
export function formatPolynomial(f: Polynomial, variable = 'x'): string {
  const c = trimPolynomial(f)
  if (c.length === 0) return '0'
  let out = ''
  for (let i = c.length - 1; i >= 0; i--) {
    const k = c[i]!
    if (k === 0) continue
    const sign = k < 0 ? '-' : '+'
    const mag = Math.abs(k)
    // The coefficient is dropped when it is 1 and there is a variable to carry it.
    const coeff = mag === 1 && i > 0 ? '' : String(mag)
    const power = i === 0 ? '' : i === 1 ? variable : `${variable}${superscript(i)}`
    out += out === '' ? (k < 0 ? '-' : '') + coeff + power : ` ${sign} ${coeff}${power}`
  }
  return out
}

const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9'

/**
 * Parse an integer polynomial: a sum of signed terms, each an integer, a power
 * of the variable, or both ("2x^3", "2*x^3", "-x", "7"). Unicode superscripts
 * and the minus sign U+2212 are accepted, so text pasted from a paper works.
 *
 * Throws an Error whose message is written to be shown to the user.
 */
export function parsePolynomial(src: string, variable = 'x'): Polynomial {
  const s = src
    .replace(/\s+/g, '')
    .replace(/−/g, '-')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => '^' + run.replace(/./g, (d) => String(SUPERSCRIPTS.indexOf(d))))
  if (s === '') throw new Error('empty expression')

  const coeffs: Polynomial = []
  let i = 0
  let sign = 1

  if (s[i] === '+' || s[i] === '-') {
    sign = s[i] === '-' ? -1 : 1
    i++
  }

  for (;;) {
    // ── one term: [integer] [*] [variable [^ integer]] ──────────────────────
    let digits = ''
    while (isDigit(s[i])) digits += s[i++]
    let coeff: number | null = digits === '' ? null : Number(digits)

    if (s[i] === '*') {
      if (coeff === null) throw new Error(`"*" needs a number before it (position ${i + 1})`)
      i++
    }

    let exponent = 0
    if (s[i] === variable) {
      i++
      exponent = 1
      if (s[i] === '^') {
        i++
        let e = ''
        while (isDigit(s[i])) e += s[i++]
        if (e === '') throw new Error(`missing exponent after "${variable}^"`)
        exponent = Number(e)
        if (exponent > MAX_EXPONENT) throw new Error(`exponent ${exponent} is too large (max ${MAX_EXPONENT})`)
      }
      if (coeff === null) coeff = 1
    } else if (coeff === null) {
      const at = s[i] === undefined ? 'end of expression' : `"${s[i]}" (position ${i + 1})`
      throw new Error(`expected a number or "${variable}" at ${at}`)
    }

    while (coeffs.length <= exponent) coeffs.push(0)
    coeffs[exponent] = (coeffs[exponent] ?? 0) + sign * coeff

    // ── separator, or we are done ───────────────────────────────────────────
    if (i >= s.length) break
    const sep = s[i]
    if (sep !== '+' && sep !== '-') throw new Error(`unexpected "${sep}" at position ${i + 1}`)
    sign = sep === '-' ? -1 : 1
    i++
    if (i >= s.length) throw new Error(`expression ends with "${sep}"`)
  }

  return trimPolynomial(coeffs)
}

/**
 * Parse the right-hand side of "y² = f(x)" — the input form for the curve
 * demos. The left side is optional but, when written, must be y²; anything
 * else is a typo worth reporting rather than silently ignoring.
 */
export function parseCurveEquation(src: string, variable = 'x'): Polynomial {
  const eq = src.indexOf('=')
  if (eq < 0) return parsePolynomial(src, variable)

  const lhs = src.slice(0, eq).replace(/\s+/g, '').replace(/²/g, '^2')
  if (lhs !== 'y^2') {
    throw new Error(`left side must be y² (got "${src.slice(0, eq).trim() || 'nothing'}")`)
  }
  return parsePolynomial(src.slice(eq + 1), variable)
}
