const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

async function verify() {
  const base = new URL(process.env.LIVE_BASE || "http://localhost:8030");
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    args: ["--no-sandbox"],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, serviceWorkers: "block",
    });
    await context.route("**/*posthog.com/**", route => route.abort());
    await context.route("**/ingest/**", route => route.abort());

    let scoringCalls = 0;
    let pending;
    const page = await context.newPage();
    await context.route("**/score", route => {
      scoringCalls++;
      pending = route;
    });
    await page.goto(new URL("/add?qa=1", base).href);

    const memo = "문을 잡아드렸어요";
    const input = page.getByRole("textbox", { name: /한 줄 메모/ });
    const preview = page.getByAltText("오늘의 한 컷 미리보기");
    const nav = page.getByRole("navigation", { name: "주요 메뉴" });
    const openDex = async () => {
      await nav.locator('a[href="/dex"]').click();
      await page.waitForURL("**/dex");
    };
    await input.fill(memo);
    await page.locator('input[type="file"]').setInputFiles(path.join(__dirname, "../public/icons/icon-192.png"));
    await openDex();
    await page.goBack();
    await preview.waitFor();
    assert.equal(await input.inputValue(), memo);
    assert.equal(await preview.evaluate(async img => { await img.decode(); return img.naturalWidth; }), 192);

    const request = page.waitForRequest("**/score");
    await page.getByRole("button", { name: "AI 채점", exact: true }).click();
    await request;
    await openDex();
    await nav.locator('a[href="/add"]').click();
    await page.getByRole("button", { name: /보는 중/ }).waitFor();
    assert.equal(await input.inputValue(), memo);

    await openDex();
    const response = page.waitForResponse("**/score");
    await pending.fulfill({ json: { score: 1, comment: "돌아와도 남은 판정", tags: [], source: "ai" } });
    await response;
    await page.goBack();
    await page.getByText("돌아와도 남은 판정", { exact: true }).waitFor();
    assert.equal(await preview.evaluate(async img => { await img.decode(); return img.naturalWidth; }), 192);
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL(new URL("/", base).href);
    await nav.locator('a[href="/add"]').click();
    await input.waitFor();
    assert.equal(await input.inputValue(), "");
    assert.equal(await preview.count(), 0);
    assert.equal(await page.getByText("돌아와도 남은 판정", { exact: true }).count(), 0);
    assert.equal(await page.evaluate(text =>
      JSON.parse(localStorage.getItem("virtue.rebirth.v1")).deeds.filter(deed => deed.memo === text).length,
    memo), 1);
    await page.getByText(/오늘 채점 2회 남음/).waitFor();
    assert.equal(scoringCalls, 1);
    console.log("PASS: photo and memo, pending and completed score across navigation, one call and one save");
  } finally {
    await browser.close();
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
