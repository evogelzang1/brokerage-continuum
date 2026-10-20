import { useState, useMemo } from 'react'
import CurrencyInput from '../CurrencyInput'
import { openHtml, escapeHtml } from '../../lib/pdfExport'
import s from '../shared.module.css'
import styles from './exchange.module.css'
import {
  DEFAULTS, PROFILE, EMPTY_PROFILE,
  computeLeaseVsOwn, buildGuidance, fmt$, fmtPct, fmtRate,
} from './leaseVsOwnModel'

const BRAND = 'Matthews Real Estate Investment Services'
const fmtYrs = v => `${v} yr${v === 1 ? '' : 's'}`

// Rows shared by the on-screen preview and the printed PDF so they cannot drift.
function buildReport(f, calc, guide) {
  const assumptions = [
    ['Building Size', `${Math.round(calc.sf).toLocaleString('en-US')} SF`],
    ['Purchase Price', `${fmt$(calc.price)} (${fmt$(calc.pricePerSf)}/SF)`],
    ['Market Lease Rate', `${fmtRate(f.leaseRate)} ${calc.nnn ? 'NNN' : 'Gross'}`],
    ['Rent Escalation', `${fmtPct(f.rentEscalation)}/yr`],
    ['Operating Expenses', `$${(f.opex ?? 0).toFixed(2)}/SF/yr, +${fmtPct(f.expenseGrowth)}/yr`],
    ['Capital Reserves (owner)', `$${(f.capReserves ?? 0).toFixed(2)}/SF/yr`],
    ['Analysis Period', fmtYrs(calc.years)],
  ]
  const financing = [
    ['Down Payment', `${fmtPct(f.downPct)} (${fmt$(calc.price * (f.downPct / 100))})`],
    ['Loan', `${fmt$(calc.loan0)} @ ${fmtPct(f.rate)}, ${f.amort}-yr amort`],
    ['Annual Debt Service', fmt$(calc.annualDS)],
    ['Closing Costs', `${fmtPct(f.closingPct)} (${fmt$(calc.closing)})`],
    ['Appreciation', `${fmtPct(f.appreciation)}/yr`],
    ['Selling Costs at Exit', fmtPct(f.sellingPct)],
    ['Opportunity Cost of Capital', fmtPct(f.discountRate)],
    ['Tax Effects', f.taxRate > 0 ? `${fmtPct(f.taxRate)} marginal, ${fmtPct(f.landPct)} land, ${fmtPct(f.saleTaxRate)} on sale gain` : 'Not modeled'],
  ]
  const compare = [
    ['Year-1 Monthly Cost', fmt$(calc.yr1.leaseMonthly), fmt$(calc.yr1.ownMonthly)],
    ['Year-1 Cost per SF', fmtRate(calc.yr1.leasePerSf), fmtRate(calc.yr1.ownPerSf)],
    [`${calc.years}-Year Cash Outlay`, fmt$(calc.leaseTotal), fmt$(calc.ownOutlay)],
    ['Equity Recovered at Exit', '—', fmt$(calc.netProceeds)],
    [`Net ${calc.years}-Year Cost`, fmt$(calc.leaseTotal), fmt$(calc.ownNetCost)],
    ['Present Value of Cost', fmt$(calc.npvLease), fmt$(calc.npvOwn)],
  ]
  const headline = [
    ['PV Advantage', `${calc.npvAdvantage >= 0 ? 'Own' : 'Lease'} by ${fmt$(Math.abs(calc.npvAdvantage))}`],
    ['Breakeven Lease Rate', fmtRate(calc.breakevenRate)],
    ['Breakeven Year', calc.breakevenYear ? `Year ${calc.breakevenYear}` : `Beyond ${calc.years} yrs`],
  ]
  const profileLine = Object.entries(PROFILE)
    .map(([k, def]) => { const opt = def.options.find(o => o[0] === guide.profile[k]); return opt ? opt[1] : null })
    .filter(Boolean)
    .join(' · ')
  return { assumptions, financing, compare, headline, profileLine }
}

export default function LeaseVsOwn() {
  const [previewOpen, setPreviewOpen] = useState(true)
  const [f, setF] = useState({ ...DEFAULTS })
  const [profile, setProfile] = useState({ ...EMPTY_PROFILE })
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const pick = (k, v) => setProfile(p => ({ ...p, [k]: p[k] === v ? null : v }))

  const calc = useMemo(() => computeLeaseVsOwn(f), [f])
  const guide = useMemo(() => ({ ...buildGuidance(calc, f, profile), profile }), [calc, f, profile])
  const report = useMemo(() => buildReport(f, calc, guide), [f, calc, guide])

  const advClass = calc.npvAdvantage >= 0 ? s.positive : s.negative
  const ownWins = calc.npvAdvantage >= 0

  const handleExport = () => {
    const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    const rowsHtml = (rows) => rows.map(([l, v], i) => `<div class="row ${i % 2 ? 'alt' : ''}"><span>${escapeHtml(l)}</span><span>${escapeHtml(v)}</span></div>`).join('')
    const yearRows = calc.rows.map(r => `<tr class="${r.year % 2 ? '' : 'alt'}"><td>${r.year}</td><td>${fmt$(r.leaseGross)}</td><td>${fmt$(r.ownGross)}</td><td>${fmt$(r.cumLease)}</td><td>${fmt$(r.ownNetIfSold)}</td><td class="${r.advantageIfSold >= 0 ? 'pos' : 'neg'}">${fmt$(r.advantageIfSold)}</td></tr>`).join('')

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title> </title>
<style>
@page{size:letter;margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
html,body{margin:0;padding:0}
body{font-family:'Inter',-apple-system,sans-serif;color:#1a1a1a;line-height:1.25;font-size:8px;padding:.3in}
.banner{background:#101828;color:#fff;padding:6px 12px;display:flex;justify-content:space-between;align-items:center;border-radius:3px;margin-bottom:3px}
.banner h1{font-size:12px;margin:0;font-weight:700;letter-spacing:.02em}
.banner span{font-size:7.5px;opacity:.75}
.meta{font-size:8px;color:#6e7378;margin-bottom:5px}
.verdict{display:flex;align-items:baseline;gap:8px;border-radius:3px;padding:4px 8px;margin-bottom:5px;border:1px solid}
.verdict.own{background:#dafbe1;border-color:#4ac26b;color:#116329}
.verdict.lease{background:#dbeafe;border-color:#93c5fd;color:#0969da}
.verdict strong{font-size:11px}
.verdict em{font-style:normal;font-size:8px;opacity:.85}
.two-col{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.section{font-size:8px;font-weight:700;color:#0969da;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #d0d7de;padding:3px 0 1px;margin:5px 0 2px}
.row{display:flex;justify-content:space-between;padding:1.5px 4px;font-size:8px;line-height:1.25}
.row span:first-child{color:#6e7378}.row span:last-child{font-weight:600}
.alt{background:#f5f7fa}
table{width:100%;border-collapse:collapse;font-size:8px;margin-top:2px}
th{text-align:right;padding:2px 4px;font-weight:700;border-bottom:1px solid #d0d7de;background:#f5f7fa}
th:first-child{text-align:left}
td{text-align:right;padding:1.5px 4px}
td:first-child{text-align:left;color:#6e7378;font-weight:500}
tr.alt{background:#fafbfc}
td.pos{color:#116329;font-weight:600}td.neg{color:#a40e26;font-weight:600}
tr.hl td{border-top:1px solid #d0d7de;font-weight:700}
ul{margin:2px 0 0 12px;padding:0}
li{margin:1px 0;font-size:8px}
li.own::marker{color:#116329}li.lease::marker{color:#0969da}
.footer{margin-top:6px;font-size:6.5px;color:#999;border-top:1px solid #d0d7de;padding-top:3px;text-align:center}
</style></head><body>
<div class="banner"><h1>LEASE VS OWN ANALYSIS</h1><span>${BRAND}</span></div>
<div class="meta">${f.clientName ? `Prepared for: ${escapeHtml(f.clientName)} &mdash; ` : ''}Industrial owner/user &mdash; ${escapeHtml(dateStr)}${report.profileLine ? ` &mdash; Profile: ${escapeHtml(report.profileLine)}` : ''}</div>
<div class="verdict ${guide.side}"><strong>Guidance: ${escapeHtml(guide.verdict)}</strong><em>${escapeHtml(guide.note)}</em></div>
<div class="two-col">
<div><div class="section">Property &amp; Lease</div>${rowsHtml(report.assumptions)}</div>
<div><div class="section">Financing &amp; Exit</div>${rowsHtml(report.financing)}</div>
</div>
<div class="section">Side by Side</div>
<table><thead><tr><th></th><th>Lease</th><th>Own</th></tr></thead><tbody>
${report.compare.map(([l, a, b], i) => `<tr class="${i % 2 ? 'alt' : ''}"><td>${escapeHtml(l)}</td><td>${escapeHtml(a)}</td><td>${escapeHtml(b)}</td></tr>`).join('')}
<tr class="hl"><td>Present Value Advantage</td><td class="${ownWins ? '' : 'pos'}">${ownWins ? '—' : fmt$(-calc.npvAdvantage)}</td><td class="${ownWins ? 'pos' : ''}">${ownWins ? fmt$(calc.npvAdvantage) : '—'}</td></tr>
</tbody></table>
<div class="two-col" style="margin-top:4px">
<div><div class="section">Headline</div>${rowsHtml(report.headline)}</div>
<div><div class="section">Why</div><ul>${guide.reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('')}${guide.flags.map(fl => `<li class="${fl.side}">${escapeHtml(fl.text)}</li>`).join('')}</ul></div>
</div>
<div class="section">Year by Year</div>
<table><thead><tr><th>Year</th><th>Lease Cost</th><th>Own Cost</th><th>Cum. Lease</th><th>Own Net if Sold</th><th>Own Advantage</th></tr></thead><tbody>${yearRows}</tbody></table>
<div class="footer">Costs are pre-tax cash unless a marginal rate is entered. "Own Net if Sold" is cumulative owner outlay less net sale proceeds (value less selling costs, loan payoff and any sale tax) in that year. Present values discount at the opportunity cost of capital, which is the return the business would earn on the down payment if it leased instead. Property taxes in California reset to the purchase price at acquisition. For analysis purposes only; consult a qualified tax/legal professional. &mdash; Matthews REIS</div>
</body></html>`
    openHtml(html)
  }

  return (
    <div className={styles.splitLayout}>
      <div className={styles.inputPane}>
        <div className={s.inputGrid}>
          <div className={s.fieldGroup}>
            <label className={s.label}>Prepared For</label>
            <input className={s.input} value={f.clientName} onChange={e => set('clientName', e.target.value)} placeholder="Company / principal" />
          </div>
        </div>

        <div className={s.sectionLabel}>Occupier Profile</div>
        <div className={s.inputGrid}>
          {Object.entries(PROFILE).map(([key, def]) => (
            <div key={key} className={s.fieldGroup}>
              <label className={s.label}>{def.label}</label>
              <div className={styles.goalChips}>
                {def.options.map(([v, label]) => (
                  <button
                    key={v}
                    className={`${styles.goalChip} ${profile[key] === v ? styles.goalChipActive : ''}`}
                    onClick={() => pick(key, v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className={s.sectionLabel}>Property &amp; Lease</div>
        <div className={s.inputGrid}>
          <CurrencyInput label="Building Size (SF)" hint="Rentable square feet the business occupies." value={f.sf} onChange={v => set('sf', v)} prefix="" suffix=" SF" />
          <CurrencyInput label="Purchase Price" hint={`Asking or underwritten price. ${fmt$(calc.pricePerSf)}/SF at current inputs.`} value={f.purchasePrice} onChange={v => set('purchasePrice', v)} />
          <CurrencyInput label="Market Lease Rate ($/SF/mo)" hint="Comparable industrial rent for this building." value={f.leaseRate} onChange={v => set('leaseRate', v)} />
          <div className={s.fieldGroup}>
            <label className={s.label}>Lease Type</label>
            <div className={styles.toggleRow}>
              <button className={`${styles.toggleBtn} ${f.leaseType === 'nnn' ? styles.toggleActive : ''}`} onClick={() => set('leaseType', 'nnn')}>NNN</button>
              <button className={`${styles.toggleBtn} ${f.leaseType === 'gross' ? styles.toggleActive : ''}`} onClick={() => set('leaseType', 'gross')}>Gross</button>
            </div>
            <div className={s.hint}>NNN: tenant pays taxes, insurance and CAM on top of rent. Gross: landlord pays them.</div>
          </div>
          <CurrencyInput label="Rent Escalation (%/yr)" hint="Industrial leases typically step 3–4% annually." value={f.rentEscalation} onChange={v => set('rentEscalation', v)} prefix="" suffix="%" />
          <CurrencyInput label="Analysis Period (yrs)" hint="How long the business expects to occupy. 1–30." value={f.years} onChange={v => set('years', v)} prefix="" />
        </div>

        <div className={s.sectionLabel}>Operating Costs</div>
        <div className={s.inputGrid}>
          <CurrencyInput label="Operating Expenses ($/SF/yr)" hint="Property taxes, insurance, CAM. CA taxes reset to ~1.1–1.25% of the purchase price." value={f.opex} onChange={v => set('opex', v)} />
          <CurrencyInput label="Expense Growth (%/yr)" hint="Applies to opex and reserves on both paths." value={f.expenseGrowth} onChange={v => set('expenseGrowth', v)} prefix="" suffix="%" />
          <CurrencyInput label="Capital Reserves ($/SF/yr)" hint="Owner-only: roof, HVAC, paving, dock equipment." value={f.capReserves} onChange={v => set('capReserves', v)} />
        </div>

        <div className={s.sectionLabel}>Financing</div>
        <div className={s.inputGrid}>
          <CurrencyInput label="Down Payment %" hint="SBA 504 owner-user: 10%. Conventional: 25–35%." value={f.downPct} onChange={v => set('downPct', v)} prefix="" suffix="%" />
          <CurrencyInput label="Interest Rate" hint="Blended rate if SBA 504 (bank first + CDC second)." value={f.rate} onChange={v => set('rate', v)} prefix="" suffix="%" />
          <CurrencyInput label="Amortization (yrs)" hint="SBA 504: 25 yrs. Conventional: 20–25." value={f.amort} onChange={v => set('amort', v)} prefix="" />
          <CurrencyInput label="Closing Costs %" hint="Title, escrow, lender fees, SBA fees. 2–3%." value={f.closingPct} onChange={v => set('closingPct', v)} prefix="" suffix="%" />
        </div>

        <div className={s.sectionLabel}>Appreciation &amp; Exit</div>
        <div className={s.inputGrid}>
          <CurrencyInput label="Appreciation (%/yr)" hint="Long-run industrial value growth. 2–4% is defensible." value={f.appreciation} onChange={v => set('appreciation', v)} prefix="" suffix="%" />
          <CurrencyInput label="Selling Costs %" hint="Commission plus closing at exit. 4–6%." value={f.sellingPct} onChange={v => set('sellingPct', v)} prefix="" suffix="%" />
        </div>

        <div className={s.sectionLabel}>Capital &amp; Taxes</div>
        <div className={s.inputGrid}>
          <CurrencyInput label="Opportunity Cost of Capital" hint="What the business earns on cash it keeps. Drives the present-value comparison." value={f.discountRate} onChange={v => set('discountRate', v)} prefix="" suffix="%" />
          <CurrencyInput label="Marginal Tax Rate" hint="0 = ignore taxes. Rent is deductible; so are interest, opex and depreciation when owning." value={f.taxRate} onChange={v => set('taxRate', v)} prefix="" suffix="%" />
          {f.taxRate > 0 && <>
            <CurrencyInput label="Land Allocation %" hint="Non-depreciable share of price. Building depreciates over 39 yrs." value={f.landPct} onChange={v => set('landPct', v)} prefix="" suffix="%" />
            <CurrencyInput label="Tax on Sale Gain %" hint="Blended rate on recapture + appreciation at exit. 0 if 1031 or continued hold." value={f.saleTaxRate} onChange={v => set('saleTaxRate', v)} prefix="" suffix="%" />
          </>}
        </div>

        <div className={s.outputCard}>
          <div className={s.outputTitle}>Year-1 Occupancy Cost</div>
          <div className={s.outputRow}><span className={s.outputLabel}>Lease (rent{calc.nnn ? ' + NNN' : ''})</span><span className={s.outputValue}>{fmt$(calc.yr1.leaseMonthly)}/mo · {fmtRate(calc.yr1.leasePerSf)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Own (debt service + opex + reserves)</span><span className={s.outputValue}>{fmt$(calc.yr1.ownMonthly)}/mo · {fmtRate(calc.yr1.ownPerSf)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Cash at Close (down + closing)</span><span className={`${s.outputValue} ${s.accent}`}>{fmt$(calc.cashAtClose)}</span></div>
        </div>

        <div className={s.outputCard}>
          <div className={s.outputTitle}>{calc.years}-Year Comparison</div>
          <div className={s.outputRow}><span className={s.outputLabel}>Total Lease Cost</span><span className={s.outputValue}>{fmt$(calc.leaseTotal)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Total Owner Outlay</span><span className={s.outputValue}>{fmt$(calc.ownOutlay)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Equity Recovered at Exit</span><span className={s.outputValue}>{fmt$(calc.netProceeds)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Net Cost of Owning</span><span className={s.outputValue}>{fmt$(calc.ownNetCost)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Nominal Advantage</span><span className={`${s.outputValue} ${calc.nominalAdvantage >= 0 ? s.positive : s.negative}`}>{calc.nominalAdvantage >= 0 ? 'Own' : 'Lease'} by {fmt$(Math.abs(calc.nominalAdvantage))}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>PV of Leasing / Owning</span><span className={s.outputValue}>{fmt$(calc.npvLease)} / {fmt$(calc.npvOwn)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>PV Advantage @ {fmtPct(f.discountRate)}</span><span className={`${s.outputValue} ${advClass}`}>{ownWins ? 'Own' : 'Lease'} by {fmt$(Math.abs(calc.npvAdvantage))}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Breakeven Lease Rate</span><span className={`${s.outputValue} ${s.accent}`}>{fmtRate(calc.breakevenRate)}</span></div>
          <div className={s.outputRow}><span className={s.outputLabel}>Breakeven Year</span><span className={s.outputValue}>{calc.breakevenYear ? `Year ${calc.breakevenYear}` : `Beyond ${calc.years} yrs`}</span></div>
        </div>

        <div className={s.outputCard}>
          <div className={s.outputTitle}>Guidance</div>
          <div className={s.outputRow}><span className={s.outputLabel}>Verdict</span><span className={`${s.outputValue} ${guide.side === 'own' ? s.positive : s.accent}`}>{guide.verdict}</span></div>
          <div className={s.hint} style={{ marginBottom: 8 }}>{guide.note}</div>
          {guide.reasons.map(r => <div key={r} className={s.hint} style={{ color: 'var(--text)', marginBottom: 4 }}>• {r}</div>)}
          {guide.flags.map(fl => (
            <div key={fl.text} className={s.hint} style={{ marginBottom: 4, color: fl.side === 'own' ? 'var(--green)' : fl.side === 'lease' ? 'var(--accent)' : 'var(--text-muted)' }}>• {fl.text}</div>
          ))}
        </div>
      </div>

      {previewOpen ? (
        <LeaseVsOwnPreview f={f} calc={calc} guide={guide} report={report} onExport={handleExport} onClose={() => setPreviewOpen(false)} />
      ) : (
        <button
          onClick={() => setPreviewOpen(true)}
          style={{
            position: 'sticky', top: 0, height: 'fit-content',
            fontSize: 11, fontWeight: 600, fontFamily: 'inherit',
            color: 'var(--text-muted)', background: 'var(--bg-card)',
            border: '1px solid var(--border)', borderRadius: 6,
            padding: '8px 6px', cursor: 'pointer', writingMode: 'vertical-rl',
            textOrientation: 'mixed', letterSpacing: '0.04em',
          }}
          title="Show PDF preview"
        >
          ◀ Show Preview
        </button>
      )}
    </div>
  )
}

function LeaseVsOwnPreview({ f, calc, guide, report, onExport, onClose }) {
  const dateStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  const ownWins = calc.npvAdvantage >= 0
  const p = {
    outer: { width: 460, flexShrink: 0, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', position: 'sticky', top: 0, background: '#fff' },
    header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderBottom: '1px solid var(--border)', background: 'var(--bg-hover)' },
    headerTitle: { fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' },
    body: { maxHeight: 720, overflowY: 'auto' },
    wrap: { padding: '10px 14px', fontFamily: "'Inter', -apple-system, sans-serif", color: '#1a1a1a', fontSize: 9, lineHeight: 1.3, background: '#fff' },
    banner: { background: '#101828', color: '#fff', padding: '6px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: 3, marginBottom: 4 },
    bannerTitle: { fontSize: 11, margin: 0, fontWeight: 700 },
    bannerSub: { fontSize: 7.5, opacity: 0.7 },
    meta: { fontSize: 8.5, color: '#6e7378', marginBottom: 6 },
    verdict: { display: 'flex', alignItems: 'baseline', gap: 8, borderRadius: 3, padding: '4px 8px', marginBottom: 6, border: '1px solid' },
    verdictOwn: { background: '#dafbe1', borderColor: '#4ac26b', color: '#116329' },
    verdictLease: { background: '#dbeafe', borderColor: '#93c5fd', color: '#0969da' },
    grid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 },
    section: { fontSize: 8, fontWeight: 700, color: '#0969da', textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1px solid #d0d7de', padding: '3px 0 1px', margin: '6px 0 2px' },
    row: { display: 'flex', justifyContent: 'space-between', padding: '1px 3px', fontSize: 8.5, lineHeight: 1.25 },
    rowAlt: { background: '#f5f7fa' },
    rowLabel: { color: '#6e7378' },
    rowValue: { fontWeight: 600 },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 8, marginTop: 3 },
    th: { textAlign: 'right', padding: '2px 4px', fontWeight: 700, borderBottom: '1px solid #d0d7de', background: '#f5f7fa', color: '#1a1a1a' },
    thFirst: { textAlign: 'left' },
    td: { textAlign: 'right', padding: '2px 4px', fontSize: 8, color: '#1a1a1a' },
    tdFirst: { textAlign: 'left', color: '#6e7378', fontWeight: 500 },
    trAlt: { background: '#fafbfc' },
    pos: { color: '#116329', fontWeight: 600 },
    neg: { color: '#a40e26', fontWeight: 600 },
    hlTd: { borderTop: '1px solid #d0d7de', fontWeight: 700 },
    ul: { margin: '2px 0 0 12px', padding: 0 },
    li: { margin: '1px 0', fontSize: 8 },
    footer: { marginTop: 6, fontSize: 7, color: '#999', borderTop: '1px solid #d0d7de', paddingTop: 3, textAlign: 'center' },
  }
  const Rows = ({ rows }) => rows.map(([l, v], i) => (
    <div key={l} style={{ ...p.row, ...(i % 2 ? p.rowAlt : {}) }}>
      <span style={p.rowLabel}>{l}</span>
      <span style={p.rowValue}>{v}</span>
    </div>
  ))

  return (
    <div style={p.outer}>
      <div style={p.header}>
        <span style={p.headerTitle}>PDF Preview</span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button className={s.btnPrimary} onClick={onExport}>Export PDF</button>
          <button onClick={onClose} title="Hide preview" style={{ fontSize: 14, fontWeight: 700, fontFamily: 'inherit', color: 'var(--text-muted)', background: 'transparent', border: '1px solid var(--border)', width: 28, height: 28, borderRadius: 6, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>
      </div>
      <div style={p.body}>
        <div style={p.wrap}>
          <div style={p.banner}>
            <h1 style={p.bannerTitle}>LEASE VS OWN ANALYSIS</h1>
            <span style={p.bannerSub}>Matthews REIS</span>
          </div>
          <div style={p.meta}>{f.clientName ? `Prepared for: ${f.clientName} — ` : ''}Industrial owner/user — {dateStr}{report.profileLine ? ` — Profile: ${report.profileLine}` : ''}</div>
          <div style={{ ...p.verdict, ...(guide.side === 'own' ? p.verdictOwn : p.verdictLease) }}>
            <strong style={{ fontSize: 11 }}>Guidance: {guide.verdict}</strong>
            <span style={{ fontSize: 8, opacity: 0.85 }}>{guide.note}</span>
          </div>

          <div style={p.grid}>
            <div><div style={p.section}>Property &amp; Lease</div><Rows rows={report.assumptions} /></div>
            <div><div style={p.section}>Financing &amp; Exit</div><Rows rows={report.financing} /></div>
          </div>

          <div style={p.section}>Side by Side</div>
          <table style={p.table}>
            <thead><tr><th style={{ ...p.th, ...p.thFirst }}></th><th style={p.th}>Lease</th><th style={p.th}>Own</th></tr></thead>
            <tbody>
              {report.compare.map(([l, a, b], i) => (
                <tr key={l} style={i % 2 ? p.trAlt : {}}>
                  <td style={{ ...p.td, ...p.tdFirst }}>{l}</td><td style={p.td}>{a}</td><td style={p.td}>{b}</td>
                </tr>
              ))}
              <tr>
                <td style={{ ...p.td, ...p.tdFirst, ...p.hlTd }}>Present Value Advantage</td>
                <td style={{ ...p.td, ...p.hlTd, ...(ownWins ? {} : p.pos) }}>{ownWins ? '—' : fmt$(-calc.npvAdvantage)}</td>
                <td style={{ ...p.td, ...p.hlTd, ...(ownWins ? p.pos : {}) }}>{ownWins ? fmt$(calc.npvAdvantage) : '—'}</td>
              </tr>
            </tbody>
          </table>

          <div style={{ ...p.grid, marginTop: 4 }}>
            <div><div style={p.section}>Headline</div><Rows rows={report.headline} /></div>
            <div>
              <div style={p.section}>Why</div>
              <ul style={p.ul}>
                {guide.reasons.map(r => <li key={r} style={p.li}>{r}</li>)}
                {guide.flags.map(fl => <li key={fl.text} style={{ ...p.li, color: fl.side === 'own' ? '#116329' : fl.side === 'lease' ? '#0969da' : '#1a1a1a' }}>{fl.text}</li>)}
              </ul>
            </div>
          </div>

          <div style={p.section}>Year by Year</div>
          <table style={p.table}>
            <thead>
              <tr>
                <th style={{ ...p.th, ...p.thFirst }}>Year</th><th style={p.th}>Lease Cost</th><th style={p.th}>Own Cost</th><th style={p.th}>Cum. Lease</th><th style={p.th}>Own Net if Sold</th><th style={p.th}>Own Advantage</th>
              </tr>
            </thead>
            <tbody>
              {calc.rows.map(r => (
                <tr key={r.year} style={r.year % 2 ? {} : p.trAlt}>
                  <td style={{ ...p.td, ...p.tdFirst }}>{r.year}</td>
                  <td style={p.td}>{fmt$(r.leaseGross)}</td>
                  <td style={p.td}>{fmt$(r.ownGross)}</td>
                  <td style={p.td}>{fmt$(r.cumLease)}</td>
                  <td style={p.td}>{fmt$(r.ownNetIfSold)}</td>
                  <td style={{ ...p.td, ...(r.advantageIfSold >= 0 ? p.pos : p.neg) }}>{fmt$(r.advantageIfSold)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={p.footer}>Costs are pre-tax cash unless a marginal rate is entered. "Own Net if Sold" is cumulative owner outlay less net sale proceeds in that year. Present values discount at the opportunity cost of capital. For analysis purposes only; consult a qualified tax/legal professional. — Matthews REIS</div>
        </div>
      </div>
    </div>
  )
}
