"use client";

import { copThresholds, FIELD_AVERAGE, GUIDE_TEMPERATURES, HEATING_TYPES, type HeatingType } from "@/lib/cop";
import { locale, t, type Lang } from "@/lib/i18n";

export default function CopGuide({
  lang,
  heatingType,
  onChange,
}: {
  lang: Lang;
  heatingType: HeatingType;
  onChange: (type: HeatingType) => void;
}) {
  const cop = new Intl.NumberFormat(locale(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const temp = new Intl.NumberFormat(locale(lang), { signDisplay: "exceptZero" });

  return (
    <details className="card cop-guide">
      <summary>{t("cop.title", {}, lang)}</summary>
      <p>{t("cop.intro", {}, lang)}</p>
      <div className="cop-type">
        <span className="label">{t("cop.typeLabel", {}, lang)}</span>
        <div className="range" role="group" aria-label={t("cop.typeLabel", {}, lang)}>
          {HEATING_TYPES.map((type) => (
            <button key={type} aria-pressed={heatingType === type} onClick={() => onChange(type)}>
              {t(`heating.${type}`, {}, lang)}
            </button>
          ))}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t("cop.th.outside", {}, lang)}</th>
              <th>{t("cop.th.low", {}, lang)}</th>
              <th>{t("cop.th.normal", {}, lang)}</th>
              <th>{t("cop.th.good", {}, lang)}</th>
            </tr>
          </thead>
          <tbody>
            {GUIDE_TEMPERATURES.map((outside) => {
              const { good, ok } = copThresholds(heatingType, outside);
              return (
                <tr key={outside}>
                  <td>{temp.format(outside)} °C</td>
                  <td>&lt; {cop.format(ok)}</td>
                  <td>
                    {cop.format(ok)} – {cop.format(good)}
                  </td>
                  <td>≥ {cop.format(good)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {heatingType === "mixed" && <p>{t("cop.mixedNote", {}, lang)}</p>}
      <p>{t("cop.dhw", {}, lang)}</p>
      <p>{t("cop.field", { floor: cop.format(FIELD_AVERAGE.floor), radiators: cop.format(FIELD_AVERAGE.radiators) }, lang)}</p>
      <p className="note">{t("cop.note", {}, lang)}</p>
    </details>
  );
}
