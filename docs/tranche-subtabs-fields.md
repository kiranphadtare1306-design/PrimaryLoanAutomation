# Tranche sub-tab form field reference (BondVerse Primary Loan)

Discovered on SIT (`https://sit-f1-bondverse.akgroup.co.in/`, env **sitf1**) while filling
the MANBA loan's tranches end-to-end. Each tranche has **11 sub-tabs**, ALL of which must be
**confirmed** before the loan can be **Final Submitted**. When all 11 of a tranche are confirmed,
the loan footer increments **"Tranches: N of 8"**. Tranche 1 was completed 11/11 this way.

> Dropdown values below are the **first real option** (index 1, skipping `--Please Select--` / `ALL`),
> i.e. the "select first option" placeholder strategy. Option **values** are stable across tranches;
> cascading child dropdowns depend on the parent and need a ~1.2–1.8s wait after setting the parent.

## Reliable automation recipe (learned the hard way)
- **Fill via JS**, not coordinates (the viewport resizes 639↔695 and buttons drift):
  ```js
  const fire = el => ['input','change','blur'].forEach(t=>el.dispatchEvent(new Event(t,{bubbles:true})));
  const setSel=(id,v)=>{const e=document.getElementById(id); if(window.jQuery){window.jQuery(e).val(v).trigger('change');}else{e.value=v;fire(e);} };
  ```
- **Navigate tabs via JS** by clicking the nav item by its exact text (left "Loan Sections" tree).
- **CONFIRM → PROCEED via JS** is reliable: click the visible button whose text is exactly `CONFIRM`,
  wait ~0.8s, then click the one whose text is exactly `PROCEED`.
- **SAVE**: JS `.click()` works for most ADD forms, BUT the **Security** tab's SAVE needs a *real*
  mouse click (coordinate), not JS. If a form stays open with no error after a JS SAVE, do a real click.
- Empty-grid confirm is rejected: *"Please add at least one &lt;Tab&gt; item before confirming"* — every grid tab needs ≥1 row.
- **Date rules**: interest/principal **first dates must be AFTER disbursement** (use 25-Jan-2027 for a 25-Dec-2026 disbursement, 12-mo tenor → maturity 25-Dec-2027). **Valuation date must be in the PAST** (use 01-Dec-2026; today is 18-Dec-2026). Guarantee Valid Till may be future (25-Dec-2027).
- **Gotcha**: a generic "skip any select having an option value of 75" heuristic (to avoid page-size selects) wrongly skips `GuaranteeTypeId` (its first option value IS `75`). Handle that select explicitly.

---

## 1. Tranche Info  — `/PrimaryLoanDetails/TrancheInfo`
Pre-filled (TrancheNo/Amount/DisbursementDate). **Just CONFIRM** — no data entry.
Fields: `#trancheNo`, `#trancheAmount`, `#hdnTrancheAmount`, `#trancheDisbursementDate`.

## 2. CP Checklist (Condition Precedent) — `/PrimaryLoanConditionPrecedent`
ADD form, **document upload REQUIRED**:
| Field | id | value |
|---|---|---|
| Type | `cpType` (name Category) | `CpLegal` (CP - Legal) |
| Document | `DocumentTypeId` | `28` (Board resolution) — **cascades** from cpType |
| Status | `Status` | `1` (Draft) |
| Applicable For Tranche | `TrancheId` | `0` (All) |
| Upload Document | filepond file input (find ref) | any PDF, e.g. `resources/docs/SanctionLetter.pdf` |

## 3. CS Checklist (Condition Subsequent) — `/PrimaryLoanConditionSubsequent`
ADD form, no upload:
| Field | id | value |
|---|---|---|
| Condition | `ConditionId` | `41` (Charge creation CHG-1) |
| Due Rule | `DueRule` | `1` (After each disbursement) |
| Status | `Status` | `1` (Pending) |
| Applicable For Tranche | `TrancheId` | `0` (All) |
| Due Date | `DueDate` (text) | `25-Dec-2026` |

## 4. Covenants — `/PrimaryLoanCovenant`
ADD form. **Covenant cascades from Type**; on SIT only **Financial (68)** has a seeded covenant.
| Field | id | value |
|---|---|---|
| Covenant Type | `CovenantTypeId` | `68` (Financial) — NOT 72/Affirmative (empty) |
| Covenant | `CovenantId` | `1` (financial) — cascades, wait ~1.5s |
| Condition | `Condition` | `1` (≥) |
| **Threshold** | `Threshold` (text) | `1` — **conditionally required** when Condition is ≥/≤ |
| Frequency | `TestFrequency` | `1` (Monthly) |
| Applicable For | `TrancheId` | `0` (All) |
| Basis | `Basis` | `1` (Standalone) |
| Days Till Due | `DaysTillDue` (number) | `30` |
(Description/Formula auto-fill from the covenant; Cure Period / Monitoring End Date / Supporting Doc optional.)

## 5. Rules — `/PrimaryLoanRules` (ADD page `/AddRule`)
| Field | id | value | note |
|---|---|---|---|
| Rule Type | `RuleType` | `Penal` | reveals the rest |
| Applicable For | `TrancheId` | `0` (All) | |
| Trigger | `Trigger` | `CovenantBreach` | reveals Covenant Type |
| Covenant Type | `CovenantType` | `Financial` | appears when Trigger=Covenant Breach |
| Penal Type | `PenalType` | `Charge` | |
| Applied On | `AppliedOn` | `OverdueAmount` | |
| Basis | `Basis` | `PercentOverContractRate` | |
| Frequency | `Frequency` | `Monthly` | |
| Value | `Value` (text) | `2` | required |
Saves to grid, then CONFIRM.

## 6. Commercials — grid row "Not added"; click the row → **ADD**. Big multi-section form.
Set every empty select to first option + fill numbers:
| Field | id | value |
|---|---|---|
| Moratorium | `MoratoriumType` | `1` (None) |
| Interest Type | `InterestType` | `1` (Fixed) |
| Interest Rate | `InterestRate` | `9.5` |
| Interest Frequency | `InterestFrequency` | `1` (Monthly) |
| First Interest Date | `FirstInterestDate` | `25-Jan-2027` (**after** disbursement) |
| Interest Cycle Day | `InterestCycleDay` | `30` |
| Day Count | `DayCount` | `1` (Actual/365) |
| Interest Business-day Conv. | `InterestBusinessDayConvention` | `1` (Previous) |
| TDS Rate | `TdsRate` | `9.5` |
| Tenor (Months) | `TenorMonths` | `12` |
| Total Min Security Cover | `MinimumSecurityCover` | `1` |
| Cover Monitoring Freq | `CoverMonitoringFrequency` | `1` (Monthly) |
| Principal Repayment | `PrincipalRepaymentType` | `1` (Equal instalments) → reveals `PrincipalFrequency` |
| Principal Frequency | `PrincipalFrequency` | `1` (Monthly) |
| First Principal Date | `FirstPrincipalDate` | `25-Jan-2027` (**after** disbursement) |
| Principal Cycle Day | `PrincipalCycleDay` | `30` |
| Principal Business-day Conv. | `PrincipalBusinessDayConvention` | `1` (Previous) |
SAVE is slow (~2-3s spinner). Then CONFIRM.

## 7. Repayment Schedule — **auto-generated** amortization table from Commercials. No entry. Just CONFIRM.

## 8. Fees — ADD form:
| Field | id | value |
|---|---|---|
| Fee | `FeeNameId` | first (Processing fee) |
| Basis | `Basis` | first (Sanctioned amount) |
| Type | `FeeType` | first (One-time) |
| GST Applicable | `GstApplicable` | first (Yes) |
| Value (% or Rs) | `Value` | `1` |
(One-time fee needs no Frequency/No-of-EMI.) SAVE, CONFIRM.

## 9. Prepayment — single `Allowed` select (Yes/No).
Set `Allowed`=`true` (Yes) → reveals `ChargeBasis` (first=Amount prepaid), `NoticeDays`=`1`, `LockInMonths`=`1`, `ChargeValue`=`1`. SAVE, CONFIRM.

## 10. Security Details and Cover — `/PrimaryLoanSecurity`. ADD form, **Valuation document REQUIRED (upload)**.
| Field | id | value |
|---|---|---|
| Security | `SecurityTypeId` | first (Current assets) |
| Ranking | `RankingId` | first (Exclusive) |
| Applicable for Tranche | `TrancheId` | first real (this tranche) |
| Eligibility criteria | `EligibilityCriterionIds` (multi) | first (DPD 0 to 60) |
| Value (Rs) | `Value` | `10000000` |
| **Valuation document** | filepond (find ref_… for "Valuation document") | PDF **required** |
| Valuation date | `ValuationDate` | `01-Dec-2026` (**must be in the past**) |
**SAVE needs a REAL click.** Then CONFIRM.

## 11. LOC / Guarantee — ADD form:
| Field | id | value |
|---|---|---|
| Type | `GuaranteeTypeId` | `75` (Corporate guarantee) — note value 75 |
| Applicable For | `TrancheId` | first real (this tranche) |
| Guarantor | `Guarantor` (text) | any name |
| Amount (Rs) | `Amount` | `10000000` |
| Valid Till | `ValidTill` | `25-Dec-2027` (future OK) |
SAVE, CONFIRM.

---

### Progress (MANBA loan — id 13, borrower MANBA FINANCE LIMITED, ₹10 Cr, 8 tranches)
- Loan-level tabs: **4/4 confirmed** (Loan Details, Compliance, Rating, Bank).
- **Tranche 1: 11/11 confirmed ✅** → footer "Tranches: **1 of 8**".
- Remaining: Tranches 2–8 (× all 11 tabs each), then **FINAL SUBMIT**.

### Automation (19-Dec-2026)
This recipe is now encoded in `../src/trancheFlow.ts` (`TrancheFlow`), driven per tranche by the spec
when `TRANCHE_MODE=complete`. Field values live in `../src/testData.ts` (`trancheSubTabs`), with the
dates made relative to today (first interest/principal = today+60d, valuation = today−14d, etc.) so the
BRD date rules keep holding on any run. Implementation choices follow the "learned the hard way" notes
above: JS `.val().trigger('change')` fills (for cascades), nav + CONFIRM→PROCEED by exact text,
`GuaranteeTypeId` set explicitly to 75, Security SAVE via a real mouse click.

**Live-validated on SIT 19-Dec-2026** (loan id 13, logged-in session, read-only DOM inspection — no data changed):
- **Nav model corrected.** A tranche is an **expandable node in the left "Loan Sections" tree**, not a grid
  row. Expand "Tranche N" → its 11 sub-tab links render. `openTranche()` now routes via the Tranche Details
  overview (fresh page, all collapsed) then expands only the target, so navigation is unambiguous.
- **Each sub-tab is its own page** (its own `?Key=` URL). Only that tab's form is in the DOM, so there is
  exactly **one filepond input per page** — the earlier upload-scoping worry is moot.
- **Every expanded tranche renders its own copy of all sub-tab links**, so nav must click only the VISIBLE
  link of the active tranche (navTab does this; expanding just the target keeps it correct).
- **Controllers confirmed:** TrancheInfo, PrimaryLoanConditionPrecedent/Subsequent, PrimaryLoanCovenant,
  PrimaryLoanRules, PrimaryLoanSecurity are distinct; Commercials/Repayment/Fees/Prepayment/LOC share the
  generic `LoanDetailsAddEdit?Key=` controller → navigate by visible text.
- **CP fields confirmed:** `cpType`=CpLegal, `DocumentTypeId` cascades to 28 (Board resolution), `Status`=1,
  `TrancheId`=0; jQuery present (so `.val().trigger('change')` works).
- **Tranche rows already exist** (8 × ₹1.25 Cr; Tranche 1 = 11/11, Tranches 2–8 = 0/11). The old D-16
  "tranches can't be saved" read is fully moot for this loan.

**Partial-state gotcha → the flow is now idempotent.** "Applicable For = All" rows added on Tranche 1
(e.g. CP, CS) show up on every tranche's grid, and some sub-tabs may already be Confirmed. So each sub-tab
now **skips ADD when a data row already exists** (`gridHasDataRow`) and **skips CONFIRM when already
confirmed** (`tabConfirmed`), preventing duplicate rows and dead CONFIRM clicks.

**Still not run end-to-end.** The field ids for CS/Covenants/Rules/Commercials/Fees/Prepayment/Security/
Guarantee come from the hand-run (only CP + nav were re-verified live). First suite run should be supervised.
