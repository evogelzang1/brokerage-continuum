// Verifies the Lease vs Own engine against hand-computed figures and asserts the
// Centurion mirror (app/src/pages/brokerage-continuum/underwriting/) is 1-to-1.
// Run: npm run verify:lease-vs-own
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeLeaseVsOwn, buildGuidance, DEFAULTS } from '../src/tools/underwriting/leaseVsOwnModel.js'

const here = dirname(fileURLToPath(import.meta.url))
let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const near = (a, b, tol) => Math.abs(a - b) <= tol

// --- 1. Defaults, hand-computed 2026-10-20 ----------------------------------
// 20,000 SF @ $5.0M, $1.25 NNN +3.5%, opex $4 +3%, reserves $0.25, 10% down,
// 7% / 25 yr, 2% closing, 3% appreciation, 5% selling, 8% discount, no taxes.
const c = computeLeaseVsOwn(DEFAULTS)
check('year-1 lease gross = rent 300,000 + opex 80,000', near(c.rows[0].leaseGross, 380000, 1))
check('monthly payment on $4.5M @ 7%/25yr ≈ $31,805', near(c.monthlyPmt, 31805, 5), c.monthlyPmt.toFixed(0))
check('year-1 own gross = DS + opex + reserves ≈ 466,660', near(c.rows[0].ownGross, 466660, 60), c.rows[0].ownGross.toFixed(0))
check('cash at close = 500,000 + 100,000', near(c.cashAtClose, 600000, 1))
check('10-yr lease total ≈ 4,436,532', near(c.leaseTotal, 4436532, 200), c.leaseTotal.toFixed(0))
check('loan balance after 10 yrs ≈ 3,538,600', near(c.rows[9].loanBal, 3538600, 1500), c.rows[9].loanBal.toFixed(0))
check('terminal value ≈ 6,719,582', near(c.terminalValue, 6719582, 5))
check('net sale proceeds ≈ 2,845,000', near(c.netProceeds, 2845003, 1500), c.netProceeds.toFixed(0))
check('net cost of owning ≈ 2,546,000', near(c.ownNetCost, 2546029, 2500), c.ownNetCost.toFixed(0))
check('NPV lease ≈ 2,914,600', near(c.npvLease, 2914600, 1500), c.npvLease.toFixed(0))
check('NPV own ≈ 2,484,900', near(c.npvOwn, 2484933, 2500), c.npvOwn.toFixed(0))
check('PV advantage to owning ≈ 429,700', near(c.npvAdvantage, 429700, 3000), c.npvAdvantage.toFixed(0))
check('breakeven lease rate ≈ $1.02/SF/mo', near(c.breakevenRate, 1.0176, 0.003), c.breakevenRate.toFixed(4))
check('breakeven year is inside the window', c.breakevenYear !== null && c.breakevenYear >= 2 && c.breakevenYear <= 10, String(c.breakevenYear))
check('own advantage is monotone non-decreasing after year 1', c.rows.every((r, i) => i === 0 || r.advantageIfSold >= c.rows[i - 1].advantageIfSold - 1))

// Breakeven rate is a fixed point: leasing at that rate must zero the PV advantage.
const be = computeLeaseVsOwn({ ...DEFAULTS, leaseRate: c.breakevenRate })
check('leasing at the breakeven rate gives PV advantage ≈ 0', near(be.npvAdvantage, 0, 1), be.npvAdvantage.toFixed(2))

// --- 2. Structural properties ------------------------------------------------
const cash = computeLeaseVsOwn({ ...DEFAULTS, downPct: 100 })
check('100% down: no debt service', cash.annualDS === 0 && cash.rows.every(r => r.ds === 0))
check('100% down: loan balance zero at exit', cash.rows[9].loanBal === 0)

const shortAmort = computeLeaseVsOwn({ ...DEFAULTS, amort: 5, years: 8 })
check('loan paid off before exit: DS stops after year 5', shortAmort.rows[5].ds === 0 && shortAmort.rows[4].ds > 0)
check('loan paid off before exit: balance exactly zero', shortAmort.rows[4].loanBal === 0)

const zeroRate = computeLeaseVsOwn({ ...DEFAULTS, rate: 0 })
check('0% rate: annual DS = loan / amort', near(zeroRate.annualDS, 4500000 / 25, 1))

const gross = computeLeaseVsOwn({ ...DEFAULTS, leaseType: 'gross' })
check('gross lease: tenant does not pay opex', near(gross.rows[0].leaseGross, 300000, 1))
check('gross lease: own path unchanged', near(gross.npvOwn, c.npvOwn, 1))
check('gross lease: breakeven rate rises by the opex pass-through', gross.breakevenRate > c.breakevenRate)

const taxed = computeLeaseVsOwn({ ...DEFAULTS, taxRate: 35 })
check('tax on: lease net = gross × 0.65', near(taxed.rows[0].leaseNet, 380000 * 0.65, 1))
check('tax on: depreciation = 65% of price / 39', near(taxed.annualDep, (5000000 * 0.65) / 39, 1))
check('tax on: principal is not deducted', near(taxed.rows[0].ownNet, taxed.rows[0].ownGross - (taxed.rows[0].interest + 80000 + taxed.annualDep) * 0.35, 1))
const taxedSale = computeLeaseVsOwn({ ...DEFAULTS, taxRate: 35, saleTaxRate: 30 })
check('sale tax reduces net proceeds', taxedSale.netProceeds < taxed.netProceeds)

const empty = computeLeaseVsOwn({ ...DEFAULTS, sf: 0, purchasePrice: 0 })
check('zero inputs do not throw or produce NaN', Number.isFinite(empty.npvAdvantage) && Number.isFinite(empty.breakevenRate) && empty.breakevenYear === null)
check('years clamp to 1–30', computeLeaseVsOwn({ ...DEFAULTS, years: 99 }).rows.length === 30 && computeLeaseVsOwn({ ...DEFAULTS, years: 0 }).rows.length === 1)

// --- 3. Guidance --------------------------------------------------------------
const g0 = buildGuidance(c, DEFAULTS)
check('no profile: verdict follows the numbers', g0.verdict === 'Own' && g0.flags.length === 0)
const gShort = buildGuidance(c, DEFAULTS, { tenure: 'short' })
check('short tenure overrides a numeric own when breakeven > 4', c.breakevenYear > 4 ? gShort.verdict === 'Lease' : gShort.verdict === 'Own', `breakeven=${c.breakevenYear}`)
const gLong = buildGuidance(c, DEFAULTS, { tenure: 'long', growth: 'stable', capital: 'equity', control: 'specialized' })
check('all-own profile + numeric own = Own, agreement note', gLong.verdict === 'Own' && gLong.note === 'Numbers and profile agree.')
const leaseNumbers = computeLeaseVsOwn({ ...DEFAULTS, appreciation: 0, discountRate: 14 })
check('high opportunity cost + flat values flips the numbers to lease', leaseNumbers.npvAdvantage < 0, leaseNumbers.npvAdvantage.toFixed(0))
const gLed = buildGuidance(leaseNumbers, { ...DEFAULTS, appreciation: 0, discountRate: 14 }, { tenure: 'long', control: 'specialized' })
check('strong own profile vs numeric lease = profile-led own', gLed.verdict === 'Own (profile-led)')
const gCaveat = buildGuidance(leaseNumbers, { ...DEFAULTS, appreciation: 0, discountRate: 14 }, { control: 'specialized' })
check('weak own profile vs numeric lease = lease with caveats', gCaveat.verdict === 'Lease (with caveats)')

// --- 4. Mirror: Centurion copy must be byte-identical except the pdfExport import depth
const mirrorRoot = resolve(here, '../../app/src/pages/brokerage-continuum')
const pairs = [
  ['src/tools/underwriting/leaseVsOwnModel.js', 'underwriting/leaseVsOwnModel.js', false],
  ['src/tools/underwriting/LeaseVsOwn.jsx', 'underwriting/LeaseVsOwn.jsx', true],
  ['src/tools/Underwriting.jsx', 'Underwriting.jsx', false],
]
for (const [local, remote, hasImportDepth] of pairs) {
  const a = resolve(here, '..', local)
  const b = resolve(mirrorRoot, remote)
  if (!existsSync(b)) { check(`mirror exists: ${remote}`, false); continue }
  let ta = readFileSync(a, 'utf8')
  const tb = readFileSync(b, 'utf8')
  if (hasImportDepth) ta = ta.replace("from '../../lib/pdfExport'", "from '../lib/pdfExport'")
  check(`mirror 1-to-1: ${remote}`, ta === tb)
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
