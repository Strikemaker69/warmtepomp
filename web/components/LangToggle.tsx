"use client";

import type { Lang } from "@/lib/i18n";

export default function LangToggle({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  return (
    <div className="range" role="group" aria-label="Language / Taal / Sprache">
      {(["nl", "de", "en"] as const).map((l) => (
        <button key={l} aria-pressed={lang === l} onClick={() => onChange(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
