/**
 * Unit tests for src/lib/calculations/*. Zero external dependencies on
 * purpose (uses only Node's built-in assert) so they run with nothing
 * more than `tsx tests/calculations.test.ts` — no `npm install` required,
 * which matters in a sandbox where the package registry is unreachable.
 * (A real CI run can swap this runner for Vitest without touching the
 * library code; see package.json's "test" script.)
 */
import assert from 'node:assert/strict';
import { roundCurrency, formatINR, formatIndianNumber } from '../src/lib/calculations/currency';
import {
  computeLineItemTotals,
  computeDocumentTotals,
  determineTaxType,
  splitGst,
  computeBalanceDue,
} from '../src/lib/calculations/gst';
import {
  computeBasePay,
  computeOvertimePay,
  computeNetPay,
  payrollDenominator,
  sumPayableDays,
  sumUnpaidDayEquivalents,
  type AttendanceDayInput,
  type PayrollSettings,
} from '../src/lib/calculations/payroll';
import { computeRegularOvertimeSplit } from '../src/lib/calculations/attendance';
import {
  computeActualCost,
  computeCurrentBilledMargin,
  computeForecastFinalCost,
  computeForecastMargin,
  estimateRemainingCost,
} from '../src/lib/calculations/project-finance';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(err instanceof Error ? `    ${err.message}` : err);
  }
}

console.log('currency.ts');
test('roundCurrency rounds half away from zero', () => {
  assert.equal(roundCurrency(10.005), 10.01);
  assert.equal(roundCurrency(10.004), 10.0);
  assert.equal(roundCurrency(-5.005), -5.01);
});
test('roundCurrency survives the classic IEEE-754 trap (1.005 * 100 !== 100.5 in floating point)', () => {
  assert.equal(roundCurrency(1.005), 1.01);
  assert.equal(roundCurrency(0.145), 0.15);
});
test('formatINR uses Indian digit grouping', () => {
  assert.equal(formatINR(1250000), '₹12,50,000.00');
  assert.equal(formatINR(999), '₹999.00');
  assert.equal(formatINR(0), '₹0.00');
});
test('formatIndianNumber has no decimals', () => {
  assert.equal(formatIndianNumber(150), '150');
  assert.equal(formatIndianNumber(123456), '1,23,456');
});

console.log('gst.ts');
test('computeLineItemTotals applies discount before GST', () => {
  const r = computeLineItemTotals({ quantity: 2, rate: 90000, discountPercent: 10, gstRate: 18 });
  // gross 180000, discount 18000 => taxable 162000, gst 29160, total 191160
  assert.equal(r.taxableValue, 162000);
  assert.equal(r.gstAmount, 29160);
  assert.equal(r.total, 191160);
});
test('determineTaxType: same state is intra, different state is inter', () => {
  assert.equal(determineTaxType('Maharashtra', 'Maharashtra'), 'intra_state');
  assert.equal(determineTaxType('Maharashtra', 'Gujarat'), 'inter_state');
  assert.equal(determineTaxType('maharashtra', 'MAHARASHTRA'), 'intra_state'); // case-insensitive
});
test('splitGst: intra-state splits evenly with remainder on SGST', () => {
  const r = splitGst(63001, 'intra_state'); // odd paise
  assert.equal(r.cgstAmount + r.sgstAmount, 63001);
  assert.equal(r.igstAmount, 0);
});
test('splitGst: inter-state goes entirely to IGST', () => {
  const r = splitGst(216000, 'inter_state');
  assert.equal(r.igstAmount, 216000);
  assert.equal(r.cgstAmount, 0);
  assert.equal(r.sgstAmount, 0);
});
test('computeDocumentTotals matches the Tarang Steel seed invoice (intra-state)', () => {
  const r = computeDocumentTotals([{ quantity: 1, rate: 700000, gstRate: 18 }], 'intra_state');
  assert.equal(r.taxableValue, 700000);
  assert.equal(r.cgstAmount, 63000);
  assert.equal(r.sgstAmount, 63000);
  assert.equal(r.taxTotal, 126000);
  assert.equal(r.grandTotal, 826000);
});
test('computeDocumentTotals matches the Horizon Petro seed invoice (inter-state)', () => {
  const r = computeDocumentTotals([{ quantity: 1, rate: 1200000, gstRate: 18 }], 'inter_state');
  assert.equal(r.igstAmount, 216000);
  assert.equal(r.grandTotal, 1416000);
});
test('computeBalanceDue subtracts both payments and advances', () => {
  assert.equal(computeBalanceDue(1416000, 400000, 600000), 416000);
});

console.log('attendance.ts');
test('computeRegularOvertimeSplit: a normal 9.5-hour day with 8-hour standard shift', () => {
  const r = computeRegularOvertimeSplit('09:00', '18:30', 8);
  assert.equal(r.workedHours, 9.5);
  assert.equal(r.regularHours, 8);
  assert.equal(r.overtimeHours, 1.5);
});
test('computeRegularOvertimeSplit: overnight shift wraps past midnight', () => {
  const r = computeRegularOvertimeSplit('22:00', '06:00', 8);
  assert.equal(r.workedHours, 8);
  assert.equal(r.overtimeHours, 0);
});

console.log('payroll.ts');
const settings: PayrollSettings = {
  overtimeMultiplier: 1.5,
  standardWorkingHoursPerDay: 8,
  halfDayPayFraction: 0.5,
  payableLeaveStatuses: ['present', 'paid_leave', 'holiday', 'weekly_off'],
};

function day(status: AttendanceDayInput['status'], regularHours = 0, overtimeHours = 0, approved = true): AttendanceDayInput {
  return { status, regularHours, overtimeHours, approved };
}

test('hourly worker: base pay = approved regular hours x rate, only approved rows count', () => {
  const days = [day('present', 8, 2), day('present', 8, 0), day('absent', 0, 0, false)];
  const { basePay, overtimeRate } = computeBasePay('hourly', 120, days, settings, 30);
  assert.equal(basePay, 16 * 120); // only the two approved 8-hour days count
  assert.equal(overtimeRate, 120 * 1.5);
  assert.equal(computeOvertimePay(days, overtimeRate), 2 * 180);
});

test('daily worker: half-day counts as configured fraction of a day', () => {
  const days = [day('present'), day('half_day'), day('present'), day('absent')];
  const payableDays = sumPayableDays(days, settings);
  assert.equal(payableDays, 2.5); // 1 + 0.5 + 1 + 0
  const { basePay } = computeBasePay('daily', 800, days, settings, 30);
  assert.equal(basePay, 2000);
});

test('monthly worker: unpaid absence docks salary proportionally to the payroll-day denominator', () => {
  const days = [day('present'), day('present'), day('absent'), day('unpaid_leave')];
  const unpaid = sumUnpaidDayEquivalents(days, settings);
  assert.equal(unpaid, 2); // absent + unpaid_leave, present days don't count
  const denominator = payrollDenominator('2026-08-01', '2026-08-31', 'calendar_days');
  assert.equal(denominator, 31);
  const { basePay } = computeBasePay('monthly', 31000, days, settings, denominator);
  // 31000 - (31000/31)*2 = 31000 - 2000 = 29000
  assert.equal(basePay, 29000);
});

test('monthly worker: fixed_26 rule uses a flat 26-day denominator regardless of calendar days', () => {
  const denominator = payrollDenominator('2026-08-01', '2026-08-31', 'fixed_26');
  assert.equal(denominator, 26);
});

test('net pay = gross - advances recovered - deductions - statutory - other recoveries', () => {
  const net = computeNetPay(30000, 1000, 500, { pf: 0, esi: 0, pt: 0, tds: 0 }, 0);
  assert.equal(net, 28500);
});

console.log('project-finance.ts');
test('actual cost sums all five cost buckets, nothing double-counted', () => {
  const cost = computeActualCost({
    labourCost: 276653.95,
    projectExpenses: 9200,
    consumedMaterialsCost: 0,
    allocatedToolsCost: 0,
    vendorSubcontractorCost: 0,
  });
  assert.equal(cost, 285853.95);
});
test('forecast margin matches the seeded Horizon Petro project order of magnitude', () => {
  const actual = 374987.75;
  const committed = 10520; // approx from seed (134520 PO - 124000 received)
  const remaining = estimateRemainingCost({ actualCostToDate: actual, committedUnpaidCost: committed, plannedBudget: 5200000 });
  const forecastFinal = computeForecastFinalCost({ actualCostToDate: actual, committedUnpaidCost: committed, plannedBudget: 5200000 });
  assert.equal(forecastFinal, actual + committed + remaining);
  const margin = computeForecastMargin(6800000, forecastFinal);
  assert.ok(margin > 0, 'expected a positive forecast margin for a healthy contract');
});
test('current billed margin = invoiced revenue excl GST - actual cost to date', () => {
  assert.equal(computeCurrentBilledMargin(1200000, 374987.75), 825012.25);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
