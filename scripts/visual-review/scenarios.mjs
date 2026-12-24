export const screens = {
  coaching: 'Coaching',
  patterns: 'Results',
  results: 'Results',
  contacts: 'Contacts',
  today: 'Today',
  appointments: 'Appointments',
  home: 'Home',
};

export async function navigate(page, screen) {
  const menu = page.getByLabel('Open the menu', { exact: true });
  if (await menu.isVisible()) await menu.click();
  const nav = page.locator('.snav button').filter({ hasText: screens[screen] }).first();
  await nav.click();
  await page
    .locator('.snav button[aria-current=page]')
    .filter({ hasText: screens[screen] })
    .waitFor({ state: 'attached' });
  const exact = (text, scope = page) => scope.getByText(text, { exact: true }).first();
  if (screen === 'coaching') {
    await exact('Team', page.locator('.coachtabs')).click();
    const desk = page.locator('.managerDesk');
    for (const [days, bars] of [
      [30, 6],
      [7, 7],
    ]) {
      await exact('Last ' + days + ' days', desk).click();
      await page.waitForFunction((n) => document.querySelectorAll('.teamPlot .barWell').length === n, bars);
    }
    const plan = desk.locator('.practicePlan');
    await exact('Assign practice', plan).click();
    await plan.locator('textarea').waitFor();
    await exact('Cancel', plan).click();
    await plan.locator('textarea').waitFor({ state: 'hidden' });
  }
  if (screen === 'patterns') {
    await exact('Me').click();
    await exact('Show patterns').click();
    await exact('Show patterns · Truckers').waitFor();
  }
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    document.querySelectorAll('*').forEach((el) => {
      if (el.scrollTop) el.scrollTop = 0;
    });
    window.scrollTo(0, 0);
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

export function inspectLayout() {
  const overflow = Math.max(0, document.documentElement.scrollWidth - innerWidth);
  const clipped = [...document.querySelectorAll('button, h1, h2, h3, label, th, td, [role="tab"]')]
    .filter((el) => {
      const css = getComputedStyle(el);
      if (el.clientWidth <= 1 && el.clientHeight <= 1 && css.clip !== 'auto') return false;
      return (
        el.clientWidth &&
        ((el.scrollWidth > el.clientWidth + 1 && /hidden|clip/.test(css.overflowX)) ||
          (el.scrollHeight > el.clientHeight + 1 && /hidden|clip/.test(css.overflowY)))
      );
    })
    .map((el) => el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : ''));
  return { overflow, clipped, aiPanel: !!document.querySelector('[aria-label="AI conversation review"]') };
}
