// QR codes (for UPI links), drawn as one SVG path. The encoding is done by
// qrcode-generator (MIT licence, Kazuhiko Arase). "QR Code" is a trademark of DENSO WAVE.
import qrcode from 'qrcode-generator';

export interface Qr { size: number; path: string }

/** Medium error correction: still readable with a smudge or a crease. */
export function makeQr(text: string): Qr {
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!q.isDark(r, c)) continue;
      let run = 1; // join dark squares in a row into one rectangle
      while (c + run < n && q.isDark(r, c + run)) run++;
      path += `M${c + 4} ${r + 4}h${run}v1h-${run}z`;
      c += run - 1;
    }
  }
  return { size: n + 8, path }; // 4 squares of white around it, as the standard asks
}
