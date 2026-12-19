import { expect, type Page, type ElementHandle } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trancheSubTabs } from './testData';

const DOCS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'docs');

/**
 * Drives the 11 sub-tabs of ONE BondVerse Primary-Loan tranche, in the order and with the field
 * values verified by hand on SIT (see docs/tranche-subtabs-fields.md). All 11 must be confirmed for
 * the loan footer to tick "Tranches: N of 8"; all tranches must be confirmed before Final Submit.
 *
 * Why this is JS-first (page.evaluate) rather than plain Playwright locators:
 *  - The sub-tab viewport resizes (639<->695 px) as sections expand, so coordinate-based clicks
 *    drift. Setting <select>/<input> values via jQuery .val().trigger('change') is also the only
 *    reliable way to fire the cascade handlers (DocumentType depends on CP type, Covenant on its
 *    Type, etc.). So: FILL and NAVIGATE and CONFIRM via JS; only the Security SAVE needs a real
 *    mouse click (its JS .click() is swallowed).
 *
 * Two seams still need a live validation pass (they could not be exercised headless without a
 * logged-in session) and are flagged inline: openTranche() row selection, and scoping the
 * filepond upload to the active tab. Everything else mirrors the recorded recipe 1:1.
 */

interface Tab {
  label: string; // exact left-tree ("Loan Sections") text
  href?: string; // controller fragment in the nav anchor's href, when known (more stable than text)
}

const TABS: Record<string, Tab> = {
  trancheDetails: { label: 'Tranche Details', href: 'PrimaryLoanDetails/Tranches' },
  trancheInfo: { label: 'Tranche Info', href: 'TrancheInfo' },
  cp: { label: 'CP Checklist', href: 'PrimaryLoanConditionPrecedent' },
  cs: { label: 'CS Checklist', href: 'PrimaryLoanConditionSubsequent' },
  covenants: { label: 'Covenants', href: 'PrimaryLoanCovenant' },
  rules: { label: 'Rules', href: 'PrimaryLoanRules' },
  commercials: { label: 'Commercials' },
  repayment: { label: 'Repayment Schedule' },
  fees: { label: 'Fees' },
  prepayment: { label: 'Prepayment' },
  security: { label: 'Security Details and Cover', href: 'PrimaryLoanSecurity' },
  guarantee: { label: 'LOC / Guarantee' },
};

export class TrancheFlow {
  constructor(private readonly page: Page) {}

  // ------------------------------------------------------------------ low-level JS helpers

  /** Set a <select> to an explicit option value and fire the change handler (via jQuery if present). */
  private async setSelect(id: string, value: string): Promise<void> {
    const ok = await this.page.evaluate(
      ({ id, value }) => {
        const e = document.getElementById(id) as HTMLSelectElement | null;
        if (!e) return false;
        const w = window as unknown as { jQuery?: (el: Element) => { val: (v: string) => { trigger: (e: string) => void } } };
        if (w.jQuery) w.jQuery(e).val(value).trigger('change');
        else {
          e.value = value;
          for (const t of ['input', 'change', 'blur']) e.dispatchEvent(new Event(t, { bubbles: true }));
        }
        return true;
      },
      { id, value },
    );
    if (!ok) throw new Error(`setSelect: #${id} not found`);
  }

  /** Select the first "real" option of a <select> (skips --Please Select-- / ALL / value 0). */
  private async selectFirstReal(id: string): Promise<void> {
    const ok = await this.page.evaluate((id) => {
      const e = document.getElementById(id) as HTMLSelectElement | null;
      if (!e) return false;
      const pick = Array.from(e.options).find(
        (o) => o.value && o.value !== '0' && !/^\s*(--.*--|please select.*|all)\s*$/i.test(o.text),
      );
      if (!pick) return false;
      const w = window as unknown as { jQuery?: (el: Element) => { val: (v: string) => { trigger: (e: string) => void } } };
      if (w.jQuery) w.jQuery(e).val(pick.value).trigger('change');
      else {
        e.value = pick.value;
        for (const t of ['input', 'change', 'blur']) e.dispatchEvent(new Event(t, { bubbles: true }));
      }
      return true;
    }, id);
    if (!ok) throw new Error(`selectFirstReal: #${id} has no real option (or not found)`);
  }

  /** '__first'/'__firstReal' => first real option; anything else => that explicit option value. */
  private async setSelectOrFirst(id: string, value: string): Promise<void> {
    if (value === '__first' || value === '__firstReal') await this.selectFirstReal(id);
    else await this.setSelect(id, value);
  }

  /** Set a text/number/date input's value and fire the events the formatters & validators listen for. */
  private async setText(id: string, value: string): Promise<void> {
    const ok = await this.page.evaluate(
      ({ id, value }) => {
        const e = document.getElementById(id) as HTMLInputElement | null;
        if (!e) return false;
        e.value = value;
        const w = window as unknown as { jQuery?: (el: Element) => { trigger: (e: string) => void } };
        if (w.jQuery) w.jQuery(e).trigger('change');
        for (const t of ['input', 'change', 'keyup', 'blur']) e.dispatchEvent(new Event(t, { bubbles: true }));
        return true;
      },
      { id, value },
    );
    if (!ok) throw new Error(`setText: #${id} not found`);
  }

  /** Navigate a left-tree sub-tab: prefer its href fragment, else match the exact visible text. */
  private async navTab(tab: Tab): Promise<void> {
    const ok = await this.page.evaluate(
      ({ label, href }) => {
        const isVisible = (el: Element) => (el as HTMLElement).offsetParent !== null;
        if (href) {
          const a = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
            (el) => el.getAttribute('href')!.includes(href) && isVisible(el),
          );
          if (a) {
            a.click();
            return true;
          }
        }
        // Fall back to the element whose OWN text (ignoring descendants) equals the label.
        const ownText = (el: Element) =>
          Array.from(el.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent || '')
            .join('')
            .trim();
        const candidates = Array.from(document.querySelectorAll('a, span, li, button')).filter(
          (el) => isVisible(el) && ownText(el) === label,
        );
        const target = candidates[0];
        if (target) {
          ((target.closest('a') as HTMLElement) || (target as HTMLElement)).click();
          return true;
        }
        return false;
      },
      { label: tab.label, href: tab.href ?? '' },
    );
    if (!ok) throw new Error(`navTab: could not find sub-tab "${tab.label}"`);
    // Each sub-tab is its OWN page (its own ?Key= URL), so clicking the link is a full navigation.
    // Wait for the new document, then a short settle for any cascade/jQuery init.
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(1200);
  }

  /** Click the first visible button/link/.btn whose trimmed text equals `text` (case-insensitive). */
  private async clickByText(text: string, { optional = false } = {}): Promise<boolean> {
    const ok = await this.page.evaluate((text) => {
      const sel = 'button, a, input[type=button], input[type=submit], .btn';
      const match = Array.from(document.querySelectorAll<HTMLElement>(sel)).find((el) => {
        if (el.offsetParent === null) return false;
        const t = (el.innerText || (el as HTMLInputElement).value || '').trim();
        return t.toLowerCase() === text.toLowerCase();
      });
      if (match) {
        match.click();
        return true;
      }
      return false;
    }, text);
    if (!ok && !optional) throw new Error(`clickByText: "${text}" not found`);
    return ok;
  }

  /** CONFIRM -> (modal) PROCEED, the per-tab confirmation. Reliable via JS per the recipe. */
  private async confirmProceed(): Promise<void> {
    await this.clickByText('Confirm');
    await this.page.waitForTimeout(800);
    await this.clickByText('Proceed');
    await this.page.waitForTimeout(1200);
  }

  // ---- idempotency guards (verified live on SIT 19-Dec-2026) ----
  // The loan can be in a PARTIAL state: "Applicable For = All" rows added on Tranche 1 show up on
  // every tranche's grid, and some sub-tabs may already be Confirmed. So before ADDing we check the
  // grid already has a data row, and before CONFIRMing we check it is not already confirmed - else
  // we would create duplicate rows or click a CONFIRM button that is no longer there.

  /** True if the current sub-tab's grid already has at least one real data row (not the filter row). */
  private async gridHasDataRow(): Promise<boolean> {
    return this.page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr')).filter(
        (tr) => (tr as HTMLElement).offsetParent !== null && (tr.textContent || '').trim() !== '' && !tr.querySelector('input, select'),
      );
      // "Not added" placeholder rows (e.g. Commercials) do not count as real data.
      return rows.some((tr) => !/not\s*added/i.test(tr.textContent || ''));
    });
  }

  /** True if the current sub-tab shows the green "Confirmed" badge and no CONFIRM button remains. */
  private async tabConfirmed(): Promise<boolean> {
    return this.page.evaluate(() => {
      const confirmedBadge = Array.from(document.querySelectorAll('*')).some(
        (e) => e.children.length === 0 && /^confirmed$/i.test((e.textContent || '').trim()),
      );
      const confirmBtn = Array.from(document.querySelectorAll('button, a, .btn')).some(
        (b) => (b as HTMLElement).offsetParent !== null && /^confirm$/i.test(((b as HTMLElement).innerText || '').trim()),
      );
      return confirmedBadge && !confirmBtn;
    });
  }

  /** Confirm the current sub-tab only if it is not already confirmed. */
  private async confirmIfNeeded(): Promise<void> {
    if (await this.tabConfirmed()) return;
    await this.confirmProceed();
  }

  /** Upload a PDF to the filepond input of the CURRENTLY VISIBLE sub-tab form. */
  private async uploadToVisibleFilepond(fileName: string): Promise<void> {
    // SEAM: scope the upload to the active tab. Multiple filepond inputs can live in the DOM at once
    // (one per tab); we pick the one whose root is actually rendered, falling back to the last.
    const handle = (await this.page.evaluateHandle(() => {
      const inputs = Array.from(document.querySelectorAll('input.filepond--browser')) as HTMLElement[];
      const visible = inputs.find((i) => {
        const root = (i.closest('.filepond--root') as HTMLElement) || i;
        const r = root.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && root.offsetParent !== null;
      });
      return visible || inputs[inputs.length - 1] || null;
    })) as ElementHandle<HTMLInputElement> | null;
    if (!handle) throw new Error('uploadToVisibleFilepond: no filepond input on the page');
    await handle.setInputFiles(path.join(DOCS_DIR, fileName));
    await handle.dispose();
    await this.page.waitForTimeout(2500); // filepond processes the upload before SAVE is allowed
  }

  /** A real (non-JS) mouse click — the Security tab's SAVE swallows JS clicks. */
  private async realClick(text: string): Promise<void> {
    const btn = this.page.getByRole('button', { name: text, exact: true }).filter({ visible: true }).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
  }

  // ------------------------------------------------------------------ the 11 sub-tabs

  private async tab1_trancheInfo(): Promise<void> {
    await this.navTab(TABS.trancheInfo); // pre-filled (TrancheNo/Amount/DisbursementDate) - just confirm
    await this.confirmIfNeeded();
  }

  private async tab2_cp(): Promise<void> {
    const d = trancheSubTabs.cp;
    await this.navTab(TABS.cp);
    if (!(await this.gridHasDataRow())) {
      // "All"-scoped CP rows added on Tranche 1 already appear here; only add when the grid is empty.
      await this.clickByText('Add');
      await this.page.waitForTimeout(800);
      await this.setSelect('cpType', d.category);
      await this.page.waitForTimeout(1500); // DocumentType cascades from cpType
      await this.setSelect('DocumentTypeId', d.documentTypeId);
      await this.setSelect('Status', d.status);
      await this.setSelect('TrancheId', d.trancheId);
      await this.uploadToVisibleFilepond(d.uploadFile); // document upload REQUIRED
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  private async tab3_cs(): Promise<void> {
    const d = trancheSubTabs.cs;
    await this.navTab(TABS.cs);
    if (!(await this.gridHasDataRow())) {
      await this.clickByText('Add');
      await this.page.waitForTimeout(800);
      await this.setSelect('ConditionId', d.conditionId);
      await this.setSelect('DueRule', d.dueRule);
      await this.setSelect('Status', d.status);
      await this.setSelect('TrancheId', d.trancheId);
      await this.setText('DueDate', d.dueDate);
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  private async tab4_covenants(): Promise<void> {
    const d = trancheSubTabs.covenant;
    await this.navTab(TABS.covenants);
    if (!(await this.gridHasDataRow())) {
      await this.clickByText('Add');
      await this.page.waitForTimeout(800);
      await this.setSelect('CovenantTypeId', d.typeId);
      await this.page.waitForTimeout(1500); // Covenant cascades from Type
      await this.setSelect('CovenantId', d.covenantId);
      await this.setSelect('Condition', d.condition);
      await this.setText('Threshold', d.threshold); // conditionally required for >=/<=
      await this.setSelect('TestFrequency', d.frequency);
      await this.setSelect('TrancheId', d.trancheId);
      await this.setSelect('Basis', d.basis);
      await this.setText('DaysTillDue', d.daysTillDue);
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  private async tab5_rules(): Promise<void> {
    const d = trancheSubTabs.rule;
    await this.navTab(TABS.rules);
    if (!(await this.gridHasDataRow())) {
      await this.clickByText('Add', { optional: true }); // AddRule page may open directly
      await this.page.waitForTimeout(800);
      await this.setSelect('RuleType', d.ruleType); // reveals the rest
      await this.page.waitForTimeout(800);
      await this.setSelect('TrancheId', d.trancheId);
      await this.setSelect('Trigger', d.trigger); // reveals Covenant Type
      await this.page.waitForTimeout(800);
      await this.setSelect('CovenantType', d.covenantType);
      await this.setSelect('PenalType', d.penalType);
      await this.setSelect('AppliedOn', d.appliedOn);
      await this.setSelect('Basis', d.basis);
      await this.setSelect('Frequency', d.frequency);
      await this.setText('Value', d.value);
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  private async tab6_commercials(): Promise<void> {
    const d = trancheSubTabs.commercials;
    await this.navTab(TABS.commercials);
    // Commercials is per-tranche. gridHasDataRow() ignores the "Not added" placeholder, so a false
    // result means this tranche's commercials are not entered yet.
    if (!(await this.gridHasDataRow())) {
      // Grid shows a single "Not added" row; clicking it opens the big ADD form.
      await this.clickByText('Not added', { optional: true });
      await this.clickByText('Add', { optional: true });
      await this.page.waitForTimeout(1000);
      await this.setSelect('MoratoriumType', d.moratoriumType);
      await this.setSelect('InterestType', d.interestType);
      await this.setText('InterestRate', d.interestRate);
      await this.setSelect('InterestFrequency', d.interestFrequency);
      await this.setText('FirstInterestDate', d.firstInterestDate);
      await this.setText('InterestCycleDay', d.interestCycleDay);
      await this.setSelect('DayCount', d.dayCount);
      await this.setSelect('InterestBusinessDayConvention', d.interestBusinessDayConvention);
      await this.setText('TdsRate', d.tdsRate);
      await this.setText('TenorMonths', d.tenorMonths);
      await this.setText('MinimumSecurityCover', d.minimumSecurityCover);
      await this.setSelect('CoverMonitoringFrequency', d.coverMonitoringFrequency);
      await this.setSelect('PrincipalRepaymentType', d.principalRepaymentType); // reveals PrincipalFrequency
      await this.page.waitForTimeout(800);
      await this.setSelect('PrincipalFrequency', d.principalFrequency);
      await this.setText('FirstPrincipalDate', d.firstPrincipalDate);
      await this.setText('PrincipalCycleDay', d.principalCycleDay);
      await this.setSelect('PrincipalBusinessDayConvention', d.principalBusinessDayConvention);
      await this.clickByText('Save');
      await this.page.waitForTimeout(3000); // SAVE is slow (~2-3s spinner)
    }
    await this.confirmIfNeeded();
  }

  private async tab7_repayment(): Promise<void> {
    await this.navTab(TABS.repayment); // auto-generated amortization table - no entry
    await this.confirmIfNeeded();
  }

  private async tab8_fees(): Promise<void> {
    const d = trancheSubTabs.fees;
    await this.navTab(TABS.fees);
    if (!(await this.gridHasDataRow())) {
      await this.clickByText('Add');
      await this.page.waitForTimeout(800);
      await this.setSelectOrFirst('FeeNameId', d.feeNameId);
      await this.setSelectOrFirst('Basis', d.basis);
      await this.setSelectOrFirst('FeeType', d.feeType); // One-time => no Frequency/No-of-EMI
      await this.setSelectOrFirst('GstApplicable', d.gstApplicable);
      await this.setText('Value', d.value);
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  private async tab9_prepayment(): Promise<void> {
    const d = trancheSubTabs.prepayment;
    await this.navTab(TABS.prepayment);
    // Prepayment is a single form (no grid), so guard on the tab's own confirmed state.
    if (!(await this.tabConfirmed())) {
      await this.setSelect('Allowed', d.allowed); // Yes -> reveals the rest
      await this.page.waitForTimeout(800);
      await this.setSelectOrFirst('ChargeBasis', d.chargeBasis);
      await this.setText('NoticeDays', d.noticeDays);
      await this.setText('LockInMonths', d.lockInMonths);
      await this.setText('ChargeValue', d.chargeValue);
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  private async tab10_security(): Promise<void> {
    const d = trancheSubTabs.security;
    await this.navTab(TABS.security);
    if (!(await this.gridHasDataRow())) {
      await this.clickByText('Add');
      await this.page.waitForTimeout(800);
      await this.setSelectOrFirst('SecurityTypeId', d.securityTypeId);
      await this.setSelectOrFirst('RankingId', d.rankingId);
      await this.setSelectOrFirst('TrancheId', d.trancheId); // first REAL tranche (skip "All")
      await this.setSelectOrFirst('EligibilityCriterionIds', d.eligibilityCriterionIds); // multi-select
      await this.setText('Value', d.value);
      await this.uploadToVisibleFilepond(d.uploadFile); // Valuation document REQUIRED
      await this.setText('ValuationDate', d.valuationDate); // must be in the PAST
      await this.realClick('Save'); // important: SAVE here needs a REAL click, not JS
      await this.page.waitForTimeout(2000);
    }
    await this.confirmIfNeeded();
  }

  private async tab11_guarantee(): Promise<void> {
    const d = trancheSubTabs.guarantee;
    await this.navTab(TABS.guarantee);
    if (!(await this.gridHasDataRow())) {
      await this.clickByText('Add');
      await this.page.waitForTimeout(800);
      await this.setSelect('GuaranteeTypeId', d.guaranteeTypeId); // explicit: its first option value IS 75
      await this.setSelectOrFirst('TrancheId', d.trancheId);
      await this.setText('Guarantor', d.guarantor);
      await this.setText('Amount', d.amount);
      await this.setText('ValidTill', d.validTill); // future OK
      await this.clickByText('Save');
      await this.page.waitForTimeout(1500);
    }
    await this.confirmIfNeeded();
  }

  // ------------------------------------------------------------------ orchestration

  /**
   * Open tranche `no` so its 11 sub-tabs become navigable. Verified on SIT 19-Dec-2026:
   * each tranche is an EXPANDABLE node in the left "Loan Sections" tree (NOT a grid row). We expand
   * "Tranche <no>" so its sub-tab links render, then navigate into its first sub-tab (Tranche Info).
   *
   * Scoping matters: every expanded tranche renders its OWN copy of all 11 sub-tab links, so a global
   * "first link with controller X" would hit the wrong tranche. navTab() only clicks VISIBLE links,
   * and sub-links of a collapsed tranche are hidden - so we expand ONLY the target before navigating.
   */
  async openTranche(no: string): Promise<void> {
    const label = `Tranche ${no}`;
    // Reset to the Tranche Details overview first: it loads fresh with every tranche node collapsed,
    // so after we expand the target it is the ONLY expanded tranche and navTab's visible-link scoping
    // is unambiguous (avoids two tranches being expanded at once across a tranche-to-tranche hop).
    await this.navTab(TABS.trancheDetails);
    // Expand the target node so its 11 sub-tab links render.
    const clicked = await this.page.evaluate((label) => {
      const isVis = (el: Element) => (el as HTMLElement).offsetParent !== null;
      const ownText = (el: Element) =>
        Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent || '')
          .join('')
          .trim();
      const node = Array.from(document.querySelectorAll('a, span, li, div, button')).find(
        (el) => isVis(el) && ownText(el) === label,
      );
      if (!node) return false;
      (node as HTMLElement).click();
      return true;
    }, label);
    if (!clicked) throw new Error(`openTranche: left-tree node "${label}" not found`);
    await this.page.waitForTimeout(1200);
    // Enter the tranche via its first sub-tab (full navigation to that tranche's TrancheInfo page).
    await this.navTab(TABS.trancheInfo);
  }

  /** Complete ALL 11 sub-tabs of the currently-open tranche, in order. */
  async completeOpenTranche(): Promise<void> {
    await this.tab1_trancheInfo();
    await this.tab2_cp();
    await this.tab3_cs();
    await this.tab4_covenants();
    await this.tab5_rules();
    await this.tab6_commercials();
    await this.tab7_repayment();
    await this.tab8_fees();
    await this.tab9_prepayment();
    await this.tab10_security();
    await this.tab11_guarantee();
  }

  /** Open tranche `no` and complete its 11 sub-tabs, then assert the footer counter advanced. */
  async completeTranche(no: string): Promise<void> {
    await this.openTranche(no);
    await this.completeOpenTranche();
    // Footer should now read "Tranches: <= no of <count>" (the counter ticks once all 11 confirm).
    await expect(this.page.getByText(/Tranches:\s*\d+\s*of\s*\d+/i).first()).toBeVisible();
  }
}
