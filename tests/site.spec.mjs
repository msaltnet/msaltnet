import { test, expect } from '@playwright/test';

test('content page footers reach the bottom of short and long viewports', async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 1440 }]) {
    await page.setViewportSize(viewport);
    for (const path of ['/thoughts/', '/ax/', '/reviews/', '/projects/', '/about/']) {
      await page.goto(path);
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      });
      const footer = await page.locator('.site-footer').boundingBox();
      expect(Math.abs(footer.y + footer.height - viewport.height), `${path} at ${viewport.width}px`).toBeLessThanOrEqual(1);
    }
  }
});

test('all content menus navigate on narrow screens and retain the current topic', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  const destinations = [['프로젝트', '/projects/'], ['AX Notes', '/ax/'],
    ['감상문', '/reviews/'], ['생각', '/thoughts/'], ['소개', '/about/'], ['검색', '/search/']];
  for (const [title, url] of destinations) {
    await page.getByRole('navigation', { name: '주요 메뉴', exact: true }).getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${url}$`));
    await expect(page.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible();
    await expect(page.locator('nav[aria-label="주요 메뉴"] [aria-current="page"]')).toHaveText(title);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    if (title === '소개') {
      await expect(page.locator('.post-content a').first()).toHaveCSS('text-decoration-line', 'underline');
    }
  }
  await page.goto('/ax/');
  await page.getByRole('link', { name: /추상화 잘하는 사람/ }).click();
  await expect(page.locator('nav[aria-label="주요 메뉴"] [aria-current="page"]')).toHaveText('AX Notes');
  await page.getByRole('link', { name: '목록으로 가기', exact: true }).click();
  await expect(page).toHaveURL(/\/ax\/$/);
});

test('article links are distinguishable from surrounding text', async ({ page }) => {
  await page.goto('/article/choi-kang-rok-sesame-tofu/');
  const content = page.locator('.post-content');
  const links = [
    content.getByRole('link', { name: '요리를 한다는 것 - 독후감' }),
    content.getByRole('link', { name: /송길영 작가 1부/ }),
  ];
  const bodyColor = await content.evaluate((element) => getComputedStyle(element).color);
  for (const link of links) {
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
    await expect(link).not.toHaveCSS('color', bodyColor);
  }
});

async function expectProjectCardsToHaveOneHeight(page, expectedHeight) {
  const heights = await page.locator('.project-card').evaluateAll((cards) =>
    cards.map((card) => card.getBoundingClientRect().height),
  );

  expect(new Set(heights).size).toBe(1);
  expect(heights[0]).toBe(expectedHeight);
}

async function expectProjectCardChildrenToBeContained(page) {
  const scrollPosition = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
  for (const image of await page.locator('.project-card-image').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate((element) => element.decode());
  }
  await page.evaluate(({ x, y }) => {
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
  }, scrollPosition);

  const bounds = await page.locator('.project-card').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const parent = card.getBoundingClientRect();
      return [...card.querySelectorAll('.project-card-image, .project-card-copy')].map((child) => {
        const rect = child.getBoundingClientRect();
        return {
          childBottom: rect.bottom,
          childLeft: rect.left,
          childRight: rect.right,
          childTop: rect.top,
          parentBottom: parent.bottom,
          parentLeft: parent.left,
          parentRight: parent.right,
          parentTop: parent.top,
        };
      });
    }),
  );

  for (const bound of bounds) {
    const tolerance = 0.5;
    expect(bound.childTop).toBeGreaterThanOrEqual(bound.parentTop - tolerance);
    expect(bound.childRight).toBeLessThanOrEqual(bound.parentRight + tolerance);
    expect(bound.childBottom).toBeLessThanOrEqual(bound.parentBottom + tolerance);
    expect(bound.childLeft).toBeGreaterThanOrEqual(bound.parentLeft - tolerance);
  }
}

test('desktop home uses an editorial sidebar and exposes the next section', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: '맛소금' })).toBeVisible();
  await expect(page.locator('.project-card')).toHaveCount(8);
  await expectProjectCardsToHaveOneHeight(page, 96);
  await expectProjectCardChildrenToBeContained(page);

  const sidebar = await page.locator('.home-sidebar').boundingBox();
  const main = await page.locator('.home-main').boundingBox();
  const articles = await page.locator('#article').boundingBox();
  expect(sidebar.x).toBeLessThan(main.x);
  expect(sidebar.width).toBeLessThan(main.width);
  expect(articles.y).toBeLessThan(900);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
  await expect(page.locator('.hero-copy')).toHaveCSS('opacity', '1');
  await page.locator('#article').scrollIntoViewIfNeeded();
  await expect(page.locator('#article')).toHaveClass(/is-visible/);
  await expect(page.locator('#article')).toHaveCSS('opacity', '1');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/home-desktop.png', fullPage: true });
});

test('mobile keeps hero copy and places sidebar content after articles', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expectProjectCardsToHaveOneHeight(page, 96);
  await expectProjectCardChildrenToBeContained(page);
  await expect(page.getByText('지구별에서 소프트웨어를 만들고,')).toBeVisible();
  await expect(page.getByText('때때로 생각을 적습니다.')).toBeVisible();

  const main = await page.locator('.home-main').boundingBox();
  const sidebar = await page.locator('.home-sidebar').boundingBox();
  expect(main.y).toBeLessThan(sidebar.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.locator('.hero-copy')).toHaveCSS('opacity', '1');
  await page.locator('#article').scrollIntoViewIfNeeded();
  await expect(page.locator('#article')).toHaveClass(/is-visible/);
  await expect(page.locator('#article')).toHaveCSS('opacity', '1');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/home-mobile.png', fullPage: true });
});

test('Korean webfonts load from local assets', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px "IBM Plex Sans KR"', '맛소금'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('16px "Noto Serif KR"', '젊은 시인에게 주는 충고'))).toBe(true);
});

test('article page presents the poem and personal note in a reading column', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/article/advice-to-a-young-poet/');
  await expect(page.getByRole('heading', { level: 1, name: '젊은 시인에게 주는 충고' })).toBeVisible();
  await expect(page.getByText('마음속의 풀리지 않는 모든 문제들에 대해')).toBeVisible();
  await expect(page.getByText('온전히 내 자신의 해답이 필요하다.')).toBeVisible();
  const article = await page.locator('.post').boundingBox();
  expect(article.width).toBeLessThanOrEqual(760);
  await page.screenshot({ path: 'test-results/article-desktop.png', fullPage: true });
});

test('reduced motion disables transitions and content remains visible', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/');
  await expect(page.locator('[data-reveal]').first()).toBeVisible();
  const duration = await page.locator('[data-reveal]').first().evaluate(
    (element) => getComputedStyle(element).transitionDuration,
  );
  expect(duration).toBe('0s');
  await context.close();
});

test('search and AI discovery work without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/');
  await expect(page.locator('#article')).toBeVisible();
  await expect(page.locator('.project-card')).toHaveCount(8);
  await page.goto('http://127.0.0.1:4173/article/cooking-book-review/');
  await expect(page.getByRole('heading', { level: 1, name: '요리를 한다는 것' })).toBeVisible();
  await expect(page.locator('a[rel="author"]')).toHaveText('맛소금');
  await expect(page.locator('.post-content')).toContainText('기승전 요리');

  for (const path of ['/sitemap.xml', '/robots.txt', '/ads.txt', '/feed.xml', '/llms.txt']) {
    const response = await context.request.get(`http://127.0.0.1:4173${path}`);
    expect(response.status(), path).toBe(200);
    const text = await response.text();
    expect(text, path).not.toContain('{{');
    expect(text, path).not.toContain('{%');
  }
  await context.close();
});

test('article images load without distortion at narrow and wide widths', async ({ page }) => {
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/article/naming-nature/', '/article/same-as-ever/']) {
      await page.goto(path);
      const images = page.locator('.post-content img');
      expect(await images.count()).toBeGreaterThan(0);
      for (const image of await images.all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
        const dimensions = await image.evaluate((img) => ({
          rendered: img.getBoundingClientRect().width / img.getBoundingClientRect().height,
          natural: img.naturalWidth / img.naturalHeight,
        }));
        expect(Math.abs(dimensions.rendered - dimensions.natural)).toBeLessThan(0.01);
      }
    }
  }
});

test('search finds an article by a title word', async ({ page }) => {
  await page.goto('/search/');
  await page.getByRole('textbox', { name: '검색어를 입력하세요' }).fill('Give');
  const result = page.locator('.pagefind-ui__result-link').first();
  await expect(result).toHaveAttribute('href', '/article/give-and-take/');
});

test('header content and page content share one column on list and article pages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const edges = async (path, content) => {
    await page.goto(path);
    const header = await page.locator('.site-header .wordmark').boundingBox();
    const nav = await page.locator('.site-header nav').boundingBox();
    const body = await page.locator(content).boundingBox();
    return { headerLeft: header.x, headerRight: nav.x + nav.width, left: body.x, right: body.x + body.width };
  };
  const list = await edges('/reviews/', '.page-shell .page-heading h1');
  const article = await edges('/article/give-and-take/', '.post-shell .post-content');
  expect(Math.abs(list.left - article.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(list.headerLeft - list.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(article.headerLeft - article.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(article.headerRight - article.right)).toBeLessThanOrEqual(1);
});

test('home and list pages share one site header and one list width on desktop', async ({ page }) => {
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const measure = async (path, list) => {
      await page.goto(path);
      const wordmark = await page.locator('.site-header .wordmark').boundingBox();
      const nav = await page.locator('.site-header nav').boundingBox();
      const header = await page.locator('.site-header').boundingBox();
      const items = await page.locator(list).boundingBox();
      return { wordmark, nav, header, items };
    };
    const home = await measure('/', '#article .article-list');
    const reviews = await measure('/reviews/', '.page-shell .article-list');
    for (const key of ['x', 'y', 'width']) {
      expect(Math.abs(home.wordmark[key] - reviews.wordmark[key]), `${width} wordmark ${key}`).toBeLessThanOrEqual(1);
      expect(Math.abs(home.nav[key] - reviews.nav[key]), `${width} nav ${key}`).toBeLessThanOrEqual(1);
    }
    expect(home.header.x).toBe(0);
    expect(home.header.width).toBe(width);
    const sidebar = await page.goto('/').then(() => page.locator('.home-sidebar').boundingBox());
    expect(sidebar.y).toBeGreaterThanOrEqual(home.header.y + home.header.height - 1);
    expect(await page.locator('.sidebar-wordmark').count()).toBe(0);
    if (width >= 1440) expect(Math.abs(home.items.width - reviews.items.width), `${width} list width`).toBeLessThanOrEqual(1);
  }
});

test('AX Notes series open in place and a post links back to its open series', async ({ page }) => {
  await page.goto('/ax/');
  const series = page.locator('#series-nanobot');
  await expect(series).not.toHaveAttribute('open', '');
  await series.locator('summary').click();
  await expect(series.getByRole('link', { name: /Telegram 연결/ })).toBeVisible();
  await page.goto('/article/nanobot-telegram/');
  await page.locator('.post-series a').click();
  await expect(page).toHaveURL(/\/ax\/#series-nanobot$/);
  await expect(page.locator('#series-nanobot')).toHaveAttribute('open', '');
});

test('Somenail offers three separate keyboard destinations', async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/projects/']) {
      await page.goto(path);
      const app = page.locator('a.project-card[href="https://somenail.msalt.net"]');
      await app.focus();
      for (const name of ['Somenail 제작기 읽기', 'Somenail 코드 보기']) {
        await page.keyboard.press('Tab');
        const link = page.getByRole('link', { name });
        await expect(link).toBeFocused();
        await expect(link).toBeInViewport();
      }
      await expect(app.locator('a')).toHaveCount(0);
    }
  }
});
