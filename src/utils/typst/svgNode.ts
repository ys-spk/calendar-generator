import { readFileSync } from 'node:fs';
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler';
import { buildCalendarYearGrid, buildTypstPageSources, buildTypstSource } from './document';
import { mplus2Fonts } from './fonts';

// フォント読み込みとコンパイラ初期化はテスト実行中に1回だけ行う
let compilerPromise: Promise<NodeCompiler> | null = null;

function getCompiler(): Promise<NodeCompiler> {
  if (!compilerPromise) {
    compilerPromise = Promise.resolve()
      .then(() => {
        const fontBlobs = mplus2Fonts.map(({ url }) => readFileSync(url));
        return NodeCompiler.create({ fontArgs: [{ fontBlobs }] });
      })
      .catch((error) => {
        compilerPromise = null;
        throw error;
      });
  }
  return compilerPromise;
}

function compileSource(
  compiler: NodeCompiler,
  source: string
): NonNullable<ReturnType<NodeCompiler['compile']>['result']> {
  const result = compiler.compile({ mainFileContent: source });
  if (result.hasError()) {
    result.printDiagnostics();
    throw new Error('Typst compilation failed');
  }
  const document = result.result;
  if (!document) {
    throw new Error('Typst compilation produced no document');
  }
  return document;
}

/** Node.js 環境で Typst ソースを SVG にコンパイルする（テスト専用） */
export async function renderCalendarSvgsInNode(year: number): Promise<string[]> {
  const compiler = await getCompiler();
  const sources = buildTypstPageSources(buildCalendarYearGrid(year));
  return sources.map((source) => compiler.svg(compileSource(compiler, source)));
}

/** Node.js 環境で Typst ソースを PDF にコンパイルする（テスト専用） */
export async function renderCalendarPdfInNode(year: number): Promise<Buffer> {
  const compiler = await getCompiler();
  const source = buildTypstSource(buildCalendarYearGrid(year));
  return compiler.pdf(compileSource(compiler, source));
}
