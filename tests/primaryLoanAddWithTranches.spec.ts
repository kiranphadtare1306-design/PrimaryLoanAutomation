import { test } from '@playwright/test';
import { LoanApp } from '../src/LoanApp';
import { TrancheFlow } from '../src/trancheFlow';
import { loan } from '../src/testData';

const USER = process.env.LOGIN_USER ?? '';
const PASS = process.env.LOGIN_PASS ?? '';
const DO_FINAL_SUBMIT = /^(1|true|y|yes)$/i.test(process.env.FINAL_SUBMIT ?? '');

// How the tranche step behaves (TRANCHE_MODE in .env):
//   complete (default) - drive all 11 sub-tabs of each tranche (CP, CS, Covenants, Rules,
//                         Commercials, Repayment, Fees, Prepayment, Security, LOC/Guarantee,
//                         Tranche Info) and confirm each, per docs/tranche-subtabs-fields.md.
//                         This is the real flow needed for Final Submit.
//   defect             - legacy D-16 regression: open the simple Add-Tranche modal and assert the
//                         SaveTranche POST is rejected 406/400 (kept so the old defect stays covered).
// Back-compat: EXPECT_TRANCHE_DEFECT=true still forces "defect" mode.
const LEGACY_DEFECT = /^(1|true|y|yes)$/i.test(process.env.EXPECT_TRANCHE_DEFECT ?? '');
const TRANCHE_MODE = (process.env.TRANCHE_MODE ?? (LEGACY_DEFECT ? 'defect' : 'complete')).toLowerCase();

const TRANCHE_COUNT = loan.tranches.length;

test.describe(`Primary Loan - add loan, fill all tabs, add ${TRANCHE_COUNT} tranches`, () => {
  test.skip(!USER || !PASS, 'Set LOGIN_USER and LOGIN_PASS in .env (see .env.example).');

  test(`create a Term Loan, confirm all tabs, add ${TRANCHE_COUNT} tranches`, async ({ page }) => {
    const app = new LoanApp(page);

    await test.step('Login', () => app.login(USER, PASS));

    await test.step('Open Loan > Add', () => app.gotoAddLoan());

    await test.step('Pick borrower & upload the 3 mandatory documents', async () => {
      await app.selectBorrower(loan.borrowerQuery, loan.borrowerName);
      await app.uploadMandatoryDocs();
      await app.submitStartForm();
    });

    await test.step('Loan Details tab - fill, save, confirm', async () => {
      await app.fillLoanDetails(loan);
      await app.saveLoanDetails();
      await app.confirmCurrentTab('Loan Details');
    });

    await test.step('Compliance / Treasury Officers tab - confirm', () => app.confirmCompliance());

    await test.step('Rating tab - select, search, save, confirm', () =>
      app.fillAndConfirmRating(loan.ratingType, loan.borrowingPeriod));

    await test.step('Bank Details tab - select bank, save, confirm', () => app.selectBankAndConfirm());

    await test.step(`Tranches (mode=${TRANCHE_MODE}, ${TRANCHE_COUNT} tranches)`, async () => {
      await app.gotoTranchesTab();
      const tranche = new TrancheFlow(page);
      for (const t of loan.tranches) {
        await test.step(`Tranche ${t.no} (Rs ${t.amount})`, async () => {
          if (TRANCHE_MODE === 'defect') {
            // Legacy D-16 regression: assert the simple Add-Tranche save is rejected 406/400.
            await app.expectTrancheSaveDefect(t.no, t.amount);
          } else {
            // Full flow: open the tranche and confirm all 11 sub-tabs so the footer ticks N of N.
            await tranche.completeTranche(t.no);
          }
        });
      }
    });

    // Final Submit needs every tranche confirmed, so it is only attempted when the full tranche
    // flow ran (not the D-16 defect regression) and the caller opts in.
    if (DO_FINAL_SUBMIT && TRANCHE_MODE !== 'defect') {
      await test.step('Final Submit', async () => {
        await app.gotoLoanDetailsTab();
        await app.finalSubmit();
      });
    }
  });
});
