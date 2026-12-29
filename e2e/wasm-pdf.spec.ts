import { expect, test } from '@playwright/test';

const REFERENCE_YEAR = '2026';

test.describe('WASM PDF出力', () => {
  // WASM ロード + CJK フォント取得のため長めのタイムアウトを設定
  test.setTimeout(120_000);

  test('PDF出力ボタンで PDF がダウンロードされる', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('spinbutton').fill(REFERENCE_YEAR);
    await page.getByRole('spinbutton').blur();

    const button = page.getByRole('button', { name: 'PDF出力', exact: true });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      // プレビュー描画に伴うレイアウトの変化を待たずにクリックを発火する。
      button.dispatchEvent('click'),
    ]);

    expect(download.suggestedFilename()).toBe(`calendar-${REFERENCE_YEAR}.pdf`);
    expect(await download.failure()).toBeNull();
    await expect(button).toBeEnabled();
  });
});
