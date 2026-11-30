import { ImageResponse } from "next/og";

const SIZES = [180, 192, 512];

export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const requested = Number((await params).size);
  const size = SIZES.includes(requested) ? requested : 192;
  const glyph = Math.round(size * 0.56);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#2a78d6",
        }}
      >
        <svg
          width={glyph}
          height={glyph}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ffffff"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 11 12 4l9 7" />
          <path d="M5 9.5V20h14V9.5" />
          <path d="M10 17.5c1-1 1-2 0-3s-1-2 0-3" />
          <path d="M14 17.5c1-1 1-2 0-3s-1-2 0-3" />
        </svg>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
