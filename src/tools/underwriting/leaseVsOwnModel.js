// Lease vs Own — pure calculation + guidance engine for industrial owner/users.
// No React in here so `scripts/verify-lease-vs-own.mjs` can assert the math under Node.
//
// Frame (see Knowledge/Code Archive "Cash Flow Tab and Honest Rent vs Buy"): both paths
// start with the same money. The tenant keeps the down payment + closing costs working at
// the opportunity cost of capital; the owner sinks them into the building and gets equity
// back at exit. Discounting every cash flow at that opportunity rate IS the
// invest-the-difference comparison, so the NPV figures are the fair ones to quote.
//
// Conventions: annual periods, end-of-year discounting, cash at close at t = 0,
// loan amortized monthly, sale at the end of the analysis period.

export const DEFAULTS = Object.freeze({
  clientName: '',
  sf: 20000,
  purchasePrice: 5000000,
  leaseRate: 1.25,          // $/SF/mo
  leaseType: 'nnn',         // 'nnn' | 'gross'
  rentEscalation: 3.5,      // %/yr
  years: 10,
  opex: 4,                  // $/SF/yr — taxes, insurance, CAM
  expenseGrowth: 3,         // %/yr
  capReserves: 0.25,        // $/SF/yr — owner only (roof, HVAC, paving)
  downPct: 10,              // SBA 504 owner-user
  rate: 7,
  amort: 25,
  closingPct: 2,
  appreciation: 3,
  sellingPct: 5,
  discountRate: 8,          // opportunity cost of capital
  taxRate: 0,               // 0 = ignore tax effects
  landPct: 35,              // non-depreciable share of price
  saleTaxRate: 0,           // blended rate on gain at exit; 0 if 1031 / hold
})

export const PROFILE = Object.freeze({
  tenure: {
    label: 'Expected time in the space',
    options: [['short', 'Under 5 yrs'], ['mid', '5–10 yrs'], ['long', '10+ yrs']],
  },
  growth: {
    label: 'Footprint outlook',
    options: [['stable', 'Stable'], ['expanding', 'Expanding fast'], ['uncertain', 'Uncertain']],
  },
  capital: {
    label: 'Best use of capital',
    options: [['business', 'Grow the business'], ['equity', 'Build real estate equity']],
  },
  control: {
    label: 'Improvements / control',
    options: [['standard', 'Standard space'], ['specialized', 'Specialized build-out']],
  },
})

export const EMPTY_PROFILE = Object.freeze({ tenure: null, growth: null, capital: null, control: null })

export const fmt$ = v => `${v < 0 ? '-' : ''}$${Math.round(Math.abs(v)).toLocaleString('en-US')}`
export const fmtPct = v => `${(v ?? 0).toFixed(2)}%`
export const fmtRate = v => `$${(v ?? 0).toFixed(2)}/SF/mo`

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const num = v => (Number.isFinite(v) ? v : 0)

function pmt(ratePerPeriod, n, pv) {
  if (n <= 0 || pv <= 0) return 0
  if (ratePerPeriod === 0) return pv / n
  const x = Math.pow(1 + ratePerPeriod, n)
  return (pv * ratePerPeriod * x) / (x - 1)
}

export function computeLeaseVsOwn(input) {
  const f = { ...DEFAULTS, ...input }
  const years = clamp(Math.floor(num(f.years)), 1, 30)
  const sf = Math.max(0, num(f.sf))
  const price = Math.max(0, num(f.purchasePrice))
  const esc = num(f.rentEscalation) / 100
  const expG = num(f.expenseGrowth) / 100
  const appr = num(f.appreciation) / 100
  const d = num(f.discountRate) / 100
  const t = clamp(num(f.taxRate) / 100, 0, 1)
  const saleT = clamp(num(f.saleTaxRate) / 100, 0, 1)
  const nnn = f.leaseType !== 'gross'
  const down = clamp(num(f.downPct) / 100, 0, 1)
  const sellPct = clamp(num(f.sellingPct) / 100, 0, 1)

  const loan0 = price * (1 - down)
  const closing = price * (num(f.closingPct) / 100)
  const cashAtClose = price * down + closing
  const basis = price + closing
  const mRate = num(f.rate) / 100 / 12
  const nMonths = Math.max(1, Math.round(num(f.amort) * 12))
  const monthlyPmt = pmt(mRate, nMonths, loan0)
  const annualDep = t > 0 ? (price * (1 - clamp(num(f.landPct) / 100, 0, 1))) / 39 : 0

  const baseRent = num(f.leaseRate) * sf * 12
  const baseOpex = num(f.opex) * sf
  const baseRes = num(f.capReserves) * sf

  let bal = loan0
  let cumLease = 0
  let cumOwn = cashAtClose
  let cumDep = 0
  let npvLease = 0
  let npvOwnFlows = cashAtClose
  let rentPvFactor = 0      // PV of $1/SF/mo of rent over the term, after tax
  let opexPvNnn = 0         // PV of pass-through opex the tenant pays under NNN
  let breakevenYear = null
  const rows = []

  for (let y = 1; y <= years; y++) {
    const g = Math.pow(1 + esc, y - 1)
    const eg = Math.pow(1 + expG, y - 1)
    const rent = baseRent * g
    const opexY = baseOpex * eg
    const resY = baseRes * eg

    let interestY = 0
    let principalY = 0
    for (let m = 0; m < 12 && bal > 0; m++) {
      const i = bal * mRate
      const p = Math.min(bal, monthlyPmt - i)
      interestY += i
      principalY += p
      bal -= p
    }
    if (bal < 0.005) bal = 0
    const dsY = interestY + principalY

    const leaseGross = rent + (nnn ? opexY : 0)
    const leaseNet = leaseGross * (1 - t)

    const ownGross = dsY + opexY + resY
    cumDep += annualDep
    const ownShield = (interestY + opexY + annualDep) * t   // principal and reserves are not deductible
    const ownNet = ownGross - ownShield

    cumLease += leaseNet
    cumOwn += ownNet

    const value = price * Math.pow(1 + appr, y)
    const sellCosts = value * sellPct
    const gain = Math.max(0, value - sellCosts - (basis - cumDep))
    const saleTax = gain * saleT
    const netProceeds = value - sellCosts - bal - saleTax
    const ownNetIfSold = cumOwn - netProceeds
    const advantageIfSold = cumLease - ownNetIfSold   // > 0: owning is ahead if sold this year
    if (breakevenYear === null && price > 0 && advantageIfSold >= 0) breakevenYear = y

    const df = Math.pow(1 + d, y)
    npvLease += leaseNet / df
    npvOwnFlows += ownNet / df
    rentPvFactor += (sf * 12 * g * (1 - t)) / df
    if (nnn) opexPvNnn += (opexY * (1 - t)) / df

    rows.push({
      year: y, rent, opex: opexY, reserves: resY,
      leaseGross, leaseNet, ds: dsY, interest: interestY, principal: principalY,
      ownGross, ownNet, cumLease, cumOwn, loanBal: bal, value, netProceeds,
      ownNetIfSold, advantageIfSold,
    })
  }

  const last = rows[rows.length - 1]
  const npvOwn = npvOwnFlows - last.netProceeds / Math.pow(1 + d, years)
  const npvAdvantage = npvLease - npvOwn   // > 0: owning is cheaper in present value
  const breakevenRate = rentPvFactor > 0 ? (npvOwn - opexPvNnn) / rentPvFactor : 0

  const first = rows[0]
  return {
    years, sf, price, nnn, loan0, closing, cashAtClose, monthlyPmt, annualDS: monthlyPmt * 12,
    annualDep, pricePerSf: sf > 0 ? price / sf : 0,
    yr1: {
      leaseMonthly: first.leaseGross / 12,
      ownMonthly: first.ownGross / 12,
      leasePerSf: sf > 0 ? first.leaseGross / 12 / sf : 0,
      ownPerSf: sf > 0 ? first.ownGross / 12 / sf : 0,
      rent: first.rent, opex: first.opex, ds: first.ds, reserves: first.reserves,
    },
    leaseTotal: cumLease,
    ownOutlay: cumOwn,
    netProceeds: last.netProceeds,
    ownNetCost: cumOwn - last.netProceeds,
    nominalAdvantage: cumLease - (cumOwn - last.netProceeds),
    principalPaid: loan0 - last.loanBal,
    appreciationGain: last.value - price,
    terminalValue: last.value,
    npvLease, npvOwn, npvAdvantage, breakevenRate, breakevenYear,
    rows,
  }
}

// Turns the numbers plus an optional occupier profile into a verdict a broker can say out loud.
export function buildGuidance(calc, input, profile = EMPTY_PROFILE) {
  const f = { ...DEFAULTS, ...input }
  const p = { ...EMPTY_PROFILE, ...profile }
  const own = calc.npvAdvantage >= 0
  const abs = Math.abs(calc.npvAdvantage)
  const pct = calc.npvLease > 0 ? (abs / calc.npvLease) * 100 : 0

  const reasons = [
    own
      ? `Owning costs ${fmt$(abs)} less in present value over ${calc.years} years (${pct.toFixed(0)}% of the lease cost).`
      : `Leasing costs ${fmt$(abs)} less in present value over ${calc.years} years (${pct.toFixed(0)}% of the lease cost).`,
    `Owning pencils out to ${fmtRate(calc.breakevenRate)} against a ${fmtRate(f.leaseRate)} market rate.`,
    calc.breakevenYear
      ? `Owning pulls ahead of leasing if the business stays at least ${calc.breakevenYear} year${calc.breakevenYear === 1 ? '' : 's'}.`
      : `Owning does not pull ahead of leasing within the ${calc.years}-year window.`,
  ]

  let lean = 0   // + own, − lease
  const flags = []
  const flag = (side, text, weight) => { flags.push({ side, text }); lean += side === 'own' ? weight : -weight }
  const shortStayFails = !calc.breakevenYear || calc.breakevenYear > 4

  if (p.tenure === 'short') {
    if (shortStayFails) flag('lease', 'A stay under 5 years is shorter than the payback on closing and selling costs; a lease with renewal options keeps the exit cheap.', 2)
    else flag('own', `Even a short stay clears the ${calc.breakevenYear}-year breakeven, so the exit cost is covered.`, 1)
  } else if (p.tenure === 'mid') {
    if (calc.breakevenYear && calc.breakevenYear <= 7) flag('own', `A 5–10 year stay clears the ${calc.breakevenYear}-year breakeven with room to spare.`, 1)
    else flag('lease', `A 5–10 year stay is tight against ${calc.breakevenYear ? `a ${calc.breakevenYear}-year` : 'no'} breakeven; owning only wins at the long end.`, 1)
  } else if (p.tenure === 'long') {
    flag('own', 'A 10+ year horizon converts rent escalations into fixed debt service and principal paydown.', 2)
  }

  if (p.growth === 'expanding') flag('lease', 'Fast growth risks outgrowing the building. If buying, buy expansion capacity (yard, mezzanine, adjacent land) or plan to become a landlord.', 1)
  else if (p.growth === 'uncertain') flag('lease', 'Uncertain headcount argues for lease flexibility: shorter term, expansion and termination options.', 1)
  else if (p.growth === 'stable') flag('own', 'A stable footprint is the ideal owner-user profile; the space fits for the whole hold.', 1)

  if (p.capital === 'business') flag('lease', `The ${fmt$(calc.cashAtClose)} down payment and closing costs would come out of the business. If it earns more than ${fmtPct(f.discountRate)} on that cash, raise the opportunity-cost input and re-check.`, 1)
  else if (p.capital === 'equity') flag('own', `Rent builds the landlord's equity; debt service builds yours: ${fmt$(calc.principalPaid)} of principal plus ${fmt$(calc.appreciationGain)} of appreciation over ${calc.years} years.`, 1)

  if (p.control === 'specialized') flag('own', 'Specialized improvements (power, clear height, racking, yard) rarely amortize inside a lease term; owning protects the build-out.', 1)
  else if (p.control === 'standard') flag('neutral', 'Standard space leases at market with no control premium either way.', 0)

  const anySelected = Object.values(p).some(Boolean)
  const numericSide = own ? 'own' : 'lease'
  const fitSide = lean > 0 ? 'own' : lean < 0 ? 'lease' : null
  const hardLease = p.tenure === 'short' && shortStayFails

  let verdict
  let note
  if (!anySelected) {
    verdict = own ? 'Own' : 'Lease'
    note = 'Select an occupier profile to weigh fit alongside the numbers.'
  } else if (hardLease && own) {
    verdict = 'Lease'
    note = 'The numbers favor owning, but not inside a stay this short. Revisit at renewal with a longer horizon.'
  } else if (!fitSide || fitSide === numericSide) {
    verdict = own ? 'Own' : 'Lease'
    note = fitSide ? 'Numbers and profile agree.' : 'Profile is mixed; the numbers decide.'
  } else if (Math.abs(lean) >= 2) {
    verdict = fitSide === 'own' ? 'Own (profile-led)' : 'Lease (profile-led)'
    note = `The ${calc.years}-year math favors ${numericSide === 'own' ? 'owning' : 'leasing'}, but the occupier profile outweighs it.`
  } else {
    verdict = own ? 'Own (with caveats)' : 'Lease (with caveats)'
    note = 'The numbers lead; the flagged profile items are the caveats to raise.'
  }

  return { verdict, side: verdict.startsWith('Own') ? 'own' : 'lease', note, reasons, flags }
}
