import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { decompress } from 'woff2-encoder';
import { mplus2Fonts } from '../src/utils/typst/fonts';

const source = new URL('../node_modules/@fontsource/m-plus-2/files/', import.meta.url);
await mkdir(new URL('../src/assets/fonts/typst/', import.meta.url), { recursive: true });

for (const { name, url } of mplus2Fonts) {
  const woff2 = await readFile(new URL(`${name}.woff2`, source));
  await writeFile(url, await decompress(woff2));
}
