import { computeShowcaseLayout } from './media-showcase';

describe('MediaShowcase — computeShowcaseLayout', () => {
  it('aproxima e amplia 3 folhinhas largas usando a largura disponível e descontando margens brancas', () => {
    const folhinhaBounds = { left: 0.15, top: 0, width: 0.70, height: 1, aspectRatio: 0.68 };
    const result = computeShowcaseLayout([
      { url: '20A.jpg', bounds: folhinhaBounds },
      { url: '20P.jpg', bounds: folhinhaBounds },
      { url: '20V.jpg', bounds: folhinhaBounds },
    ]);

    expect(result.gapPct).toBe(1.6);
    expect(result.slots.length).toBe(3);

    const totalWidth =
      result.slots.reduce((acc, s) => acc + s.frameWidthPct, 0) + 2 * result.gapPct;
    expect(totalWidth).toBeCloseTo(97, 1);
    expect(result.slots[0].frameHeightPct).toBeGreaterThan(45);
    expect(result.slots[0].imgWidthPct).toBeCloseTo(100 / 0.70, 2);
    expect(result.slots[0].imgLeftPct).toBeCloseTo((-0.15 / 0.70) * 100, 2);
  });

  it('preserva altura máxima e espaçamento padrão para itens estreitos como canetas', () => {
    const penBounds = { left: 0.40, top: 0.05, width: 0.18, height: 0.90, aspectRatio: 0.20 };
    const result = computeShowcaseLayout([
      { url: 'pen1.jpg', bounds: penBounds },
      { url: 'pen2.jpg', bounds: penBounds },
      { url: 'pen3.jpg', bounds: penBounds },
    ]);

    expect(result.gapPct).toBe(3.5);
    expect(result.slots[0].frameHeightPct).toBe(80);
  });
});
