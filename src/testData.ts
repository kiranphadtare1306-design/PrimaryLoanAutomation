// Central test data for the Primary Loan flow.
// Dates are computed relative to "today" so the record always satisfies the BRD's
// future-date rules (Drawdown Specific Date / Next Review Date must be today-or-future).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Format a Date as DD-MMM-YYYY (e.g. 18-Dec-2026), the format every date field on the screen uses. */
export function fmt(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  return `${dd}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}
function addMonths(base: Date, months: number): Date {
  const d = new Date(base);
  d.setMonth(d.getMonth() + months);
  return d;
}

const today = new Date();

/**
 * Split a total sanctioned amount into `count` tranches that sum back to the total.
 * Each tranche gets an equal share; any rounding remainder is added to the last tranche
 * so the tranche amounts always add up to exactly the sanctioned amount.
 */
export function buildTranches(totalAmount: string, count: number): Array<{ no: string; amount: string }> {
  const total = Number(totalAmount);
  const n = Math.max(1, Math.floor(count));
  const per = Math.floor(total / n);
  const list = Array.from({ length: n }, (_, i) => ({ no: String(i + 1), amount: String(per) }));
  const remainder = total - per * n;
  if (remainder > 0) list[n - 1].amount = String(per + remainder);
  return list;
}

const SANCTION_AMOUNT = '100000000'; // Rs 10 Cr
// Number of tranches (override with TRANCHE_COUNT in .env). Default 8 => eight tranches of Rs 1.25 Cr.
const TRANCHE_COUNT = Number(process.env.TRANCHE_COUNT ?? 8);

export const loan = {
  // Borrower (overridable via BORROWER_QUERY / BORROWER_NAME in .env)
  borrowerQuery: process.env.BORROWER_QUERY ?? 'MANBA',
  borrowerName: process.env.BORROWER_NAME ?? 'MANBA FINANCE LIMITED',

  // Loan Details tab
  product: 'Term Loan', // ProductId option: Term Loan | Working Capital Demand Loan | Line of Credit
  lenderCompany: 'A. K. CAPITAL FINANCE LIMITED',
  sanctionAmount: SANCTION_AMOUNT, // Rs 10 Cr
  sanctionDate: fmt(today),
  sanctionValidTill: fmt(addMonths(today, 12)),
  availabilityEnd: fmt(addMonths(today, 6)),
  minDrawdown: '10000000', // Rs 1 Cr (must be <= sanctioned amount)
  drawdownSpecificDate: fmt(addDays(today, 7)), // future, within tenor
  endUseCategory: 'Working capital', // avoids the "Other" => End Use Detail mandatory rule
  endUseDetail: 'Working capital requirements for the current financial year operations.',
  reviewFrequency: 'Quarterly', // Monthly | Quarterly | Half-yearly | Yearly
  nextReviewDate: fmt(addMonths(today, 3)), // future

  // Rating tab
  ratingType: 'Instrument', // Basel | Instrument
  borrowingPeriod: 'Long Term', // Long Term | Short Term

  // Tranches: TRANCHE_COUNT tranches that sum to the sanctioned amount; each >= minimum drawdown.
  // Default 8 tranches of Rs 1.25 Cr (override count with TRANCHE_COUNT in .env, e.g. 5).
  tranches: buildTranches(SANCTION_AMOUNT, TRANCHE_COUNT),
};

/**
 * Per-tranche sub-tab data. Each tranche has 11 sub-tabs that must all be confirmed before the
 * loan can be Final Submitted (see docs/tranche-subtabs-fields.md, verified by hand on SIT).
 * Dropdown values are the live SIT option *values*, which are stable across tranches. Dates are
 * computed relative to today so the BRD's date rules keep holding:
 *   - interest/principal first dates must be AFTER the tranche disbursement  -> today + 60d
 *   - valuation date must be in the PAST                                     -> today - 14d
 *   - CS due date / guarantee valid-till may be in the future.
 * The sentinels '__first' / '__firstReal' tell the flow to pick the first real <option>
 * (skipping "--Please Select--"/"ALL"); '__firstReal' additionally skips the "All" tranche entry
 * so the row is tied to this specific tranche.
 */
export const FIRST = '__first';
export const FIRST_REAL = '__firstReal';

export const trancheSubTabs = {
  // 2. CP Checklist (Condition Precedent) - ADD form, document upload REQUIRED.
  cp: {
    category: 'CpLegal', // #cpType -> CP - Legal
    documentTypeId: '28', // #DocumentTypeId (Board resolution); cascades from category, needs a wait
    status: '1', // Draft
    trancheId: '0', // All
    uploadFile: 'SanctionLetter.pdf',
  },
  // 3. CS Checklist (Condition Subsequent) - ADD form, no upload.
  cs: {
    conditionId: '41', // Charge creation CHG-1
    dueRule: '1', // After each disbursement
    status: '1', // Pending
    trancheId: '0', // All
    dueDate: fmt(addDays(today, 30)),
  },
  // 4. Covenants - ADD. Covenant cascades from Type; only Financial(68) has a seeded covenant on SIT.
  covenant: {
    typeId: '68', // Financial (NOT 72/Affirmative, which is empty)
    covenantId: '1', // cascades from typeId, wait ~1.5s
    condition: '1', // >=
    threshold: '1', // conditionally required when condition is >=/<=
    frequency: '1', // Monthly (#TestFrequency)
    trancheId: '0', // All
    basis: '1', // Standalone
    daysTillDue: '30',
  },
  // 5. Rules - ADD page /AddRule.
  rule: {
    ruleType: 'Penal', // reveals the rest
    trancheId: '0', // All
    trigger: 'CovenantBreach', // reveals Covenant Type
    covenantType: 'Financial',
    penalType: 'Charge',
    appliedOn: 'OverdueAmount',
    basis: 'PercentOverContractRate',
    frequency: 'Monthly',
    value: '2',
  },
  // 6. Commercials - click the "Not added" row -> ADD. Big multi-section form.
  commercials: {
    moratoriumType: '1', // None
    interestType: '1', // Fixed
    interestRate: '9.5',
    interestFrequency: '1', // Monthly
    firstInterestDate: fmt(addDays(today, 60)), // after disbursement
    interestCycleDay: '30',
    dayCount: '1', // Actual/365
    interestBusinessDayConvention: '1', // Previous
    tdsRate: '9.5',
    tenorMonths: '12',
    minimumSecurityCover: '1',
    coverMonitoringFrequency: '1', // Monthly
    principalRepaymentType: '1', // Equal instalments -> reveals PrincipalFrequency
    principalFrequency: '1', // Monthly
    firstPrincipalDate: fmt(addDays(today, 60)), // after disbursement
    principalCycleDay: '30',
    principalBusinessDayConvention: '1', // Previous
  },
  // 8. Fees - ADD. One-time fee needs no Frequency/No-of-EMI.
  fees: {
    feeNameId: FIRST, // Processing fee
    basis: FIRST, // Sanctioned amount
    feeType: FIRST, // One-time
    gstApplicable: FIRST, // Yes
    value: '1',
  },
  // 9. Prepayment - single Allowed select (Yes/No); Yes reveals the rest.
  prepayment: {
    allowed: 'true', // Yes
    chargeBasis: FIRST, // Amount prepaid
    noticeDays: '1',
    lockInMonths: '1',
    chargeValue: '1',
  },
  // 10. Security Details and Cover - ADD, Valuation document upload REQUIRED, SAVE needs a REAL click.
  security: {
    securityTypeId: FIRST, // Current assets
    rankingId: FIRST, // Exclusive
    trancheId: FIRST_REAL, // this tranche (skip "All")
    eligibilityCriterionIds: FIRST, // DPD 0 to 60 (multi-select)
    value: '10000000',
    uploadFile: 'FacilityAgreement.pdf',
    valuationDate: fmt(addDays(today, -14)), // must be in the PAST
  },
  // 11. LOC / Guarantee - ADD.
  guarantee: {
    guaranteeTypeId: '75', // Corporate guarantee - note: its first option value IS 75, handle explicitly
    trancheId: FIRST_REAL, // this tranche
    guarantor: 'A K Capital Finance Limited',
    amount: '10000000',
    validTill: fmt(addMonths(today, 12)), // future OK
  },
} as const;
