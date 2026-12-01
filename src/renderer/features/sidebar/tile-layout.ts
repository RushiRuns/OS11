/** How many of the sidebar's twelve columns a tile covers. */
export type TileSpan = 5 | 7 | 12;

/**
 * Brickwork: tiles go in pairs and the longer name gets the wider tile. Names of equal length go
 * narrow then wide, then wide then narrow. A tile left over takes the whole row. The pattern closes
 * up around any list that is switched off.
 */
export function tileSpans(names: string[]): TileSpan[] {
  return names.map((name, index) => {
    const isFirst = index % 2 === 0;
    const partner = names[isFirst ? index + 1 : index - 1];
    if (partner === undefined) return 12;
    if (name.length !== partner.length) return name.length > partner.length ? 7 : 5;
    const narrowFirst = Math.floor(index / 2) % 2 === 0;
    return isFirst === narrowFirst ? 5 : 7;
  });
}
