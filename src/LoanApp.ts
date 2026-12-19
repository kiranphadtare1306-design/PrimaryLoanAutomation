import { expect, type Page, type Locator } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'docs');

/**
 * Page object for the BondVerse Primary Loan screens.
 * Selectors below are taken from the live SIT DOM (ids, filepond inputs, select2 on #BorrowerSearch,
 * and the left-nav anchors whose href identifies each tab).
 */
export class LoanApp {
  constructor(private readonly page: Page) {}

  // ---------- low-level helpers ----------

  /** fill a text/number input and fire the events the page's formatters & validators listen for. */
  private async fillText(selector: string, value: string): Promise<void> {
    const el = this.page.locator(selector);
    await el.waitFor({ state: 'visible' });
    await el.fill(value);
    await el.evaluate((node) => {
      for (const t of ['input', 'change', 'keyup', 'blur']) node.dispatchEvent(new Event(t, { bubbles: true }));
    });
  }

  /** set a date input (DD-MMM-YYYY) and close the datepicker popup. */
  private async setDate(selector: string, value: string): Promise<void> {
    const el = this.page.locator(selector);
    await el.click();
    await el.fill(value);
    await this.page.keyboard.press('Escape');
    await el.evaluate((node) => {
      for (const t of ['input', 'change', 'blur']) node.dispatchEvent(new Event(t, { bubbles: true }));
    });
  }

  private async selectByLabel(selector: string, label: string): Promise<void> {
    await this.page.locator(selector).selectOption({ label });
  }

  private successToast(contains: string): Locator {
    return this.page.locator('.toast, .toast-message, [class*="toast"]').filter({ hasText: contains });
  }

  // ---------- flow steps ----------

  async login(user: string, pass: string): Promise<void> {
    await this.page.goto('/');
    await this.page.locator('input[name="UserId"]').fill(user);
    await this.page.locator('input[name="Password"]').fill(pass);
    await this.page.locator('button[value="Login"]').click();
    // The dashboard shows the Primary menu with a "Loan" entry.
    await expect(this.page.getByText('Primary', { exact: true }).first()).toBeVisible();
  }

  async gotoAddLoan(): Promise<void> {
    await this.page.getByRole('link', { name: 'Loan', exact: true }).first().click();
    await expect(this.page.getByRole('heading', { name: 'Loans' })).toBeVisible();
    await this.page.getByRole('link', { name: 'Add', exact: true }).click();
    await expect(this.page.getByRole('heading', { name: 'Add Loan' })).toBeVisible();
  }

  /** Select a borrower from the select2 AJAX dropdown (needs 3+ chars). */
  async selectBorrower(query: string, name: string): Promise<void> {
    await this.page.locator('#select2-BorrowerSearch-container').click();
    const search = this.page.locator('.select2-search__field');
    await search.fill(query);
    // wait for real results (not the "enter 3 or more characters" / "Searching" placeholders)
    const option = this.page.locator('.select2-results__option', { hasText: name }).first();
    await option.waitFor({ state: 'visible' });
    await option.click();
    await expect(this.page.getByText(name).first()).toBeVisible();
  }

  async uploadMandatoryDocs(): Promise<void> {
    const inputs = this.page.locator('input.filepond--browser');
    await inputs.nth(0).setInputFiles(path.join(DOCS_DIR, 'SanctionLetter.pdf'));
    await inputs.nth(1).setInputFiles(path.join(DOCS_DIR, 'FacilityAgreement.pdf'));
    await inputs.nth(2).setInputFiles(path.join(DOCS_DIR, 'SupplementalLetter.pdf'));
  }

  /** Submit the Add-Loan start form; documents upload one-by-one, then the tabbed editor opens. */
  async submitStartForm(): Promise<void> {
    await this.page.getByRole('button', { name: 'Submit', exact: true }).click();
    await this.page.waitForURL(/LoanDetailsAddEdit/i, { timeout: 120_000 });
    await expect(this.page.locator('#ProductId')).toBeVisible();
  }

  async fillLoanDetails(d: {
    product: string; lenderCompany: string; sanctionAmount: string;
    sanctionDate: string; sanctionValidTill: string; availabilityEnd: string;
    minDrawdown: string; drawdownSpecificDate: string; endUseCategory: string;
    endUseDetail: string; reviewFrequency: string; nextReviewDate: string;
  }): Promise<void> {
    await this.selectByLabel('#ProductId', d.product);
    await this.selectByLabel('#LenderCompanyId', d.lenderCompany);
    await this.fillText('#SanctionAmount', d.sanctionAmount);
    await this.setDate('#SanctionDate', d.sanctionDate);
    await this.setDate('#SanctionValidTill', d.sanctionValidTill);
    await this.setDate('#AvailabilityEnd', d.availabilityEnd);
    await this.fillText('#MinDrawdown', d.minDrawdown);
    await this.setDate('#DrawdownSpecificDate', d.drawdownSpecificDate);
    await this.selectByLabel('#EndUseCategory', d.endUseCategory);
    await this.fillText('#EndUseDetail', d.endUseDetail);
    await this.selectByLabel('#ReviewFrequency', d.reviewFrequency);
    await this.setDate('#NextReviewDate', d.nextReviewDate);
  }

  async saveLoanDetails(): Promise<void> {
    await this.page.getByRole('button', { name: 'Update', exact: true }).click();
    await expect(this.successToast('Loan Details Updated Successfully')).toBeVisible();
    // Other sections unlock after the first save.
    await expect(this.page.locator('a[href*="PrimaryIssuerRating"]')).toBeVisible();
  }

  /** Click the per-tab CONFIRM bar, then PROCEED on the modal, and wait for the success toast. */
  async confirmCurrentTab(tabName: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Confirm', exact: true }).click();
    const modal = this.page.locator('.modal:visible, [role="dialog"]:visible').first();
    await modal.getByRole('button', { name: 'Proceed', exact: true }).click();
    await expect(this.successToast(`${tabName} Confirmed Successfully`)).toBeVisible();
  }

  // Left-nav tabs are identified by the controller in their href.
  private navTab(hrefPart: string): Locator {
    return this.page.locator(`a[href*="${hrefPart}"]`).first();
  }

  async gotoLoanDetailsTab(): Promise<void> {
    await this.navTab('LoanDetailsAddEdit').click();
    await expect(this.page.locator('#ProductId')).toBeVisible();
  }

  async confirmCompliance(): Promise<void> {
    await this.navTab('PrimaryIssuerOfficer').click();
    await expect(this.page.getByRole('heading', { name: 'Compliance / Treasury Officers' })).toBeVisible();
    // Requires at least one officer (pulled from the Security Service) or confirm is rejected.
    await this.confirmCurrentTab('Compliance / Treasury Officers');
  }

  async fillAndConfirmRating(ratingType: string, borrowingPeriod: string): Promise<void> {
    await this.navTab('PrimaryIssuerRating').click();
    await expect(this.page.getByRole('heading', { name: 'Issuer Rating' })).toBeVisible();
    await this.selectByLabel('#ratingType', ratingType);
    await this.selectByLabel('#borrowingPeriod', borrowingPeriod);
    await this.page.getByRole('button', { name: 'Search', exact: true }).click();
    await this.page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(this.successToast('rating(s) saved')).toBeVisible();
    await this.confirmCurrentTab('Rating');
  }

  async selectBankAndConfirm(): Promise<void> {
    await this.navTab('PrimaryBorrowerBank').click();
    await expect(this.page.getByRole('heading', { name: 'Bank Details' })).toBeVisible();
    await this.page.locator('table input[type="checkbox"]').first().check();
    await this.page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(this.successToast('bank account(s) selected')).toBeVisible();
    await this.confirmCurrentTab('Bank Details');
  }

  async gotoTranchesTab(): Promise<void> {
    await this.navTab('/Tranches').click();
    await expect(this.page.getByRole('heading', { name: 'Tranche Details' })).toBeVisible();
  }

  /**
   * Open the Add-Tranche modal, fill it, click Save, and return the HTTP status of the
   * POST /PrimaryLoanDetails/SaveTranche call. Does not assert — callers decide what the
   * status should be (addTranche expects success, expectTrancheSaveDefect expects the D-16 reject).
   */
  async submitTranche(no: string, amount: string): Promise<number> {
    await this.page.getByRole('button', { name: 'Add' }).or(this.page.getByRole('link', { name: 'Add' })).first().click();
    const modal = this.page.locator('.modal:visible, [role="dialog"]:visible').first();
    await this.fillTextIn(modal.locator('#trancheNo'), no);
    await this.fillTextIn(modal.locator('#trancheAmount'), amount);
    const [resp] = await Promise.all([
      this.page.waitForResponse(
        (r) => /\/SaveTranche/i.test(r.url()) && r.request().method() === 'POST',
        { timeout: 30_000 },
      ),
      modal.getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    return resp.status();
  }

  /** Close the Add-Tranche modal (used after a known-defect assertion to leave the page clean). */
  private async closeTrancheModal(): Promise<void> {
    const modal = this.page.locator('.modal:visible, [role="dialog"]:visible').first();
    await modal.getByRole('button', { name: 'Cancel', exact: true }).click().catch(() => {});
  }

  /**
   * Add one tranche and expect it to SUCCEED: SaveTranche returns < 400 and the new row
   * appears in the grid. Use this once the backend SaveTranche defect (D-16) is fixed.
   */
  async addTranche(no: string, amount: string): Promise<void> {
    const status = await this.submitTranche(no, amount);
    expect(status, `SaveTranche should succeed for tranche ${no}`).toBeLessThan(400);
    await expect(this.page.getByRole('row', { name: new RegExp(`\\b${no}\\b`) }).first()).toBeVisible();
  }

  /**
   * Assert the KNOWN SaveTranche defect (D-16, reproduced on SIT 18-Dec-2026): a well-formed
   * tranche POST is rejected by the server (HTTP 406 on the first attempt, HTTP 400 after) and
   * no row is created. The client payload is correct, so this documents a server-side fault.
   * Flip EXPECT_TRANCHE_DEFECT off in .env once the backend is fixed to use addTranche() instead.
   */
  async expectTrancheSaveDefect(no: string, amount: string): Promise<number> {
    const status = await this.submitTranche(no, amount);
    expect(
      [400, 406],
      `SaveTranche known defect D-16: expected server reject (406/400) for tranche ${no}, got ${status}`,
    ).toContain(status);
    await this.closeTrancheModal();
    return status;
  }

  private async fillTextIn(el: Locator, value: string): Promise<void> {
    await el.waitFor({ state: 'visible' });
    await el.fill(value);
    await el.evaluate((node) => {
      for (const t of ['input', 'change', 'keyup', 'blur']) node.dispatchEvent(new Event(t, { bubbles: true }));
    });
  }

  async finalSubmit(): Promise<void> {
    await this.page.getByRole('button', { name: 'Final Submit', exact: true }).click();
    const modal = this.page.locator('.modal:visible, [role="dialog"]:visible').first();
    await modal.getByRole('button', { name: 'Proceed', exact: true }).click();
  }
}
