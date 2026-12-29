import qrcodeFactory from "qrcode-generator";

interface QrCodeProps {
  value: string;
  // Rendered size in px (square) — the SVG itself is a scalable viewBox, so this just sets the
  // on-page/on-print footprint, not the code's resolution/density.
  size?: number;
}

// Renders a QR code as inline SVG rects (not an <img>/dangerouslySetInnerHTML'd string) so it's a
// normal, testable part of the React tree, and so it scales crisply on both screen and print.
// Error correction level 'M' (~15% recoverable) is the generator's typical default — enough to
// survive a slightly creased printout without needing the largest, busiest code for a short URL.
export function QrCode({ value, size = 96 }: QrCodeProps) {
  const qr = qrcodeFactory(0, "M");
  qr.addData(value);
  qr.make();
  const moduleCount = qr.getModuleCount();

  const modules: Array<{ row: number; col: number }> = [];
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (qr.isDark(row, col)) modules.push({ row, col });
    }
  }

  return (
    <svg
      role="img"
      aria-label={value}
      width={size}
      height={size}
      viewBox={`0 0 ${moduleCount} ${moduleCount}`}
      shapeRendering="crispEdges"
    >
      <rect width={moduleCount} height={moduleCount} fill="#fff" />
      {modules.map(({ row, col }) => (
        <rect key={`${row}-${col}`} x={col} y={row} width={1} height={1} fill="#000" />
      ))}
    </svg>
  );
}
