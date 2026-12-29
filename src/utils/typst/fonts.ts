// 同じウェイトでは Latin を先に登録する。日本語を先にすると Node 版 Typst が
// 数字と英字に別のフォントを選ぶため、ブラウザとテストで登録順を揃える。
export const mplus2Fonts = [400, 500, 700, 800, 900].flatMap((weight) =>
  ['latin', 'japanese'].map((subset) => {
    const name = `m-plus-2-${subset}-${weight}-normal`;
    return {
      name,
      url: new URL(`../../assets/fonts/typst/${name}.ttf`, import.meta.url),
    };
  })
);
