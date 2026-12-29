import { describe, expect, it } from 'vitest';
import { pdfItemsToLines, sha256Hex } from './rosterPdf';

const item = (text: string, x: number, y: number, width = text.length * 5) => ({ text, x, y, width, height: 10 });

describe('pdfItemsToLines', () => {
  it('orders lines top to bottom and words left to right', () => {
    expect(pdfItemsToLines([
      item('Santos, Ana', 10, 680), item('Cruz,', 42, 700, 25), item('Dela', 10, 700, 28), item('Juan', 71, 700),
    ])).toEqual(['Dela Cruz, Juan', 'Santos, Ana']);
  });

  it('turns a wide gap into a column tab', () => {
    expect(pdfItemsToLines([item('Dela Cruz', 10, 700), item('Juan', 200, 700)])).toEqual(['Dela Cruz\tJuan']);
  });

  it('hashes file bytes', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer))
      .toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
