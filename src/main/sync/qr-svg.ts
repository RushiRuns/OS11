import qrcode from 'qrcode-generator';

/** The quiet border a scanner needs around a QR code, in modules (the standard says four). */
const QUIET_ZONE = 4;

/**
 * A QR code as an SVG image: black modules on a white square with its quiet border, whatever the app's theme is (a
 * scanner reads dark on light). Only the matrix comes from `qrcode-generator` 2.0.4; the picture is made here, so what
 * reaches the page is a few rectangles and no markup from a package. Error correction M, the version chosen to fit.
 * Throws if the text does not fit in the largest code.
 */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  const total = size + QUIET_ZONE * 2;

  // One rectangle per run of dark modules in a row keeps the image small.
  let path = '';
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      let end = col;
      while (end < size && qr.isDark(row, end)) end++;
      path += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h${end - col}v1h-${end - col}z`;
      col = end;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

/** The modules of a code, as rows of booleans, for tests. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => qr.isDark(r, c)));
}
