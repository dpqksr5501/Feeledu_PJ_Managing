import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });

test("tablet rotation keeps employee selection and punch actions within reach", async ({
  page,
}) => {
  const jobs = Array.from({ length: 8 }, (_, i) => ({
    id: String(i + 1),
    name: `직무 ${i + 1}`,
  }));
  const employees = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    name: `테스트 직원 ${i + 1}`,
    phone_last4: "1234",
    working: i === 0,
    open_job: i === 0 ? jobs[0] : null,
    open_shift_id: i === 0 ? "test-shift" : null,
    jobs,
  }));
  const writes: string[] = [];
  await page.route("**/api/kiosk/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/kiosk/pair")
      return route.fulfill({ json: { token: "layout-test", name: "테스트" } });
    if (path === "/api/kiosk/roster")
      return route.fulfill({
        json: { employees, academyName: "테스트", time: "" },
      });
    if (route.request().method() === "POST") writes.push(path);
    return route.abort();
  });
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.clock.install();
  await page.goto("/kiosk");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByLabel("태블릿 연결 코드").fill("12345678");
  await button("연결").click();
  for (const digit of "123") await button(digit).tap();
  await page.setViewportSize({ width: 1024, height: 600 });
  await button("4").tap();
  const first = page.getByRole("button", { name: /테스트 직원 1$/ });
  await expect(first).toBeInViewport({ ratio: 1 });
  await first.tap();
  await expect(button("퇴근")).toBeInViewport({ ratio: 1 });
  await expect(button("직무 전환 · 직무 2")).toBeInViewport({ ratio: 1 });
  await button("다시 입력").tap();

  for (const [width, height] of [
    [800, 450],
    [1280, 800],
    [740, 360],
    [375, 667],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(button("0")).toBeInViewport({ ratio: 1 });
    for (const digit of "1234") {
      await expect(button(digit)).toBeInViewport({ ratio: 1 });
      await button(digit).tap();
    }
    await expect(first).toBeInViewport({ ratio: 1 });
    const last = page.getByRole("button", { name: /테스트 직원 12$/ });
    await last.scrollIntoViewIfNeeded();
    await last.tap();
    await expect(button("직무 1 출근")).toBeInViewport({ ratio: 1 });
    await button("직무 8 출근").scrollIntoViewIfNeeded();
    await expect(button("직무 8 출근")).toBeInViewport({ ratio: 1 });
    await expect(button("다시 입력")).toBeInViewport({ ratio: 1 });
    await button("다시 입력").tap();
  }
  for (const digit of "1239") await button(digit).tap();
  await expect(page.getByText("등록되지 않은 번호입니다.")).toBeInViewport({
    ratio: 1,
  });
  await button("번호 수정").tap();
  await button("4").tap();
  await expect(first).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 800, height: 1280 });
  await expect(button("한 자리 지우기")).toBeVisible();
  await expect(first).toBeInViewport({ ratio: 1 });
  await first.tap();
  await page.clock.runFor(2000);
  await page.clock.fastForward(29000);
  await expect(page.getByLabel("입력한 번호 없음")).toBeVisible();
  expect(writes).toEqual([]);
});
