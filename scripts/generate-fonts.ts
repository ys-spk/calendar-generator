import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import { decompress } from 'woff2-encoder';

/**
 * opentype.js は WOFF2→TTF 変換時に head テーブルの created/modified を
 * new Date() で上書きするため実行ごとに出力が変わる。
 * TTF バイナリを受け取り created/modified を 0 に固定し
 * 関連チェックサムを再計算することで出力を決定的にする。
 */
function fixFontTimestamps(ttf: Buffer): Buffer {
  const buf = Buffer.from(ttf);
  const numTables = buf.readUInt16BE(4);

  for (let i = 0; i < numTables; i++) {
    const dirOffset = 12 + i * 16;
    if (buf.toString('ascii', dirOffset, dirOffset + 4) !== 'head') continue;

    const tableOffset = buf.readUInt32BE(dirOffset + 8);
    const tableLength = buf.readUInt32BE(dirOffset + 12);

    // created (head +20, 8 bytes) と modified (head +28, 8 bytes) を 0 に固定
    buf.fill(0, tableOffset + 20, tableOffset + 36);
    // font-wide チェックサム計算の前提として checkSumAdjustment をいったん 0 に
    buf.writeUInt32BE(0, tableOffset + 8);

    // head テーブルの directory entry チェックサムを再計算
    buf.writeUInt32BE(computeChecksum(buf, tableOffset, tableLength), dirOffset + 4);

    // font-wide checkSumAdjustment を再計算
    const fontCs = computeChecksum(buf, 0, buf.length);
    buf.writeUInt32BE((0xb1b0afba - fontCs) >>> 0, tableOffset + 8);

    break;
  }

  return buf;
}

function computeChecksum(buf: Buffer, offset: number, length: number): number {
  let sum = 0;
  const end = Math.min(offset + ((length + 3) & ~3), buf.length - 3);
  for (let i = offset; i < end; i += 4) {
    sum = (sum + buf.readUInt32BE(i)) >>> 0;
  }
  return sum;
}

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '..');
const fontsourceDir = resolve(projectRoot, 'node_modules/@fontsource/m-plus-2/files');
const outputDir = resolve(projectRoot, 'src/assets/fonts');

type FontEntry = {
  weight: number;
  output: string;
  subfamily: string;
  postScriptName: string;
};

const FONT_MAP: FontEntry[] = [
  {
    weight: 400,
    output: 'MPLUS2-Regular.ttf',
    subfamily: 'Regular',
    postScriptName: 'MPLUS2-Regular',
  },
  {
    weight: 500,
    output: 'MPLUS2-Medium.ttf',
    subfamily: 'Medium',
    postScriptName: 'MPLUS2-Medium',
  },
  {
    weight: 700,
    output: 'MPLUS2-Bold.ttf',
    subfamily: 'Bold',
    postScriptName: 'MPLUS2-Bold',
  },
  {
    weight: 800,
    output: 'MPLUS2-ExtraBold.ttf',
    subfamily: 'ExtraBold',
    postScriptName: 'MPLUS2-ExtraBold',
  },
  {
    weight: 900,
    output: 'MPLUS2-Black.ttf',
    subfamily: 'Black',
    postScriptName: 'MPLUS2-Black',
  },
];

async function loadSubset(path: string) {
  const sfnt = await decompress(await readFile(path));
  return opentype.parse(sfnt.slice().buffer);
}

async function convertFont(entry: FontEntry): Promise<void> {
  const outputPath = resolve(outputDir, entry.output);

  const japanesePath = resolve(fontsourceDir, `m-plus-2-japanese-${entry.weight}-normal.woff2`);
  const latinPath = resolve(fontsourceDir, `m-plus-2-latin-${entry.weight}-normal.woff2`);
  const output = await stat(outputPath, { throwIfNoEntry: false });
  if (output) {
    const inputs = await Promise.all([
      stat(japanesePath),
      stat(latinPath),
      stat(fileURLToPath(import.meta.url)),
    ]);
    if (inputs.every((input) => input.mtimeMs <= output.mtimeMs)) {
      console.log(`Skipped ${entry.output} (up to date)`);
      return;
    }
  }

  // Fontsource 6 では日付の数字や英字が日本語サブセットに含まれない。
  const font = await loadSubset(japanesePath);
  const latin = await loadSubset(latinPath);
  for (let i = 1; i < latin.glyphs.length; i++) {
    const glyph = latin.glyphs.get(i);
    glyph.unicodes = glyph.unicodes.filter((code) => !font.hasChar(String.fromCodePoint(code)));
    if (glyph.unicodes.length > 0) font.glyphs.push(font.glyphs.length, () => glyph);
  }

  // Fontsource の WOFF2 サブセットは family 名に weight 名が混入している（例: "M PLUS 2 Thin"）
  // typst が font: "M PLUS 2" で検索できるよう標準的な名前に修正する
  // opentype.js >=1.3.5 で font.names がプラットフォームネスト構造に変更されたため両方に対応する
  type NameMap = Record<string, { en: string }>;
  const platformKeys = ['unicode', 'macintosh', 'windows'] as const;
  const names = font.names as unknown as Record<string, NameMap>;
  const nameTargets: NameMap[] = platformKeys.some((p) => p in names)
    ? platformKeys.filter((p) => p in names).map((p) => names[p]!)
    : [names as unknown as NameMap];
  for (const target of nameTargets) {
    target.fontFamily = { en: 'M PLUS 2' };
    target.fontSubfamily = { en: entry.subfamily };
    target.fullName = { en: `M PLUS 2 ${entry.subfamily}` };
    target.postScriptName = { en: entry.postScriptName };
  }

  const outBuf = fixFontTimestamps(Buffer.from(font.toArrayBuffer()));
  await writeFile(outputPath, outBuf);
  console.log(`Generated ${entry.output} (${outBuf.length.toLocaleString()} bytes)`);
}

async function main() {
  await mkdir(outputDir, { recursive: true });
  await Promise.all(FONT_MAP.map(convertFont));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
