/**
 * Rebuilds reading-order lines from pdf.js text items (which are positioned
 * fragments, not lines). Pure so it can be unit-tested outside the browser.
 */
export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

export function itemsToText(items: PdfTextItem[]): string {
  type Frag = { str: string; x: number; y: number; w: number; h: number };
  const frags: Frag[] = items.map((item) => ({
    str: item.str,
    x: item.transform[4],
    y: item.transform[5],
    w: item.width,
    h: item.height || 10,
  }));

  // Group fragments into lines by y (top → bottom), tolerance relative to glyph height.
  frags.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Frag[][] = [];
  for (const f of frags) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - f.y) <= Math.max(2, line[0].h * 0.45)) line.push(f);
    else lines.push([f]);
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      let out = "";
      let prevEnd: number | null = null;
      for (const f of line) {
        if (prevEnd !== null && f.x - prevEnd > f.h * 0.15 && !out.endsWith(" ") && !f.str.startsWith(" ")) out += " ";
        out += f.str;
        prevEnd = f.x + f.w;
      }
      return out.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean)
    .join("\n");
}
