"use client";

import { useEffect, useState } from "react";
import { render, setHeatingType, startDashboard } from "@/lib/dashboard";
import { storedHeatingType, storeHeatingType, type HeatingType } from "@/lib/cop";
import CopGuide from "@/components/CopGuide";
import { detectLang, setLang, t, type Lang } from "@/lib/i18n";
import PushControl from "@/components/PushControl";
import LangToggle from "@/components/LangToggle";

export default function Dashboard() {
  const [lang, setLangState] = useState<Lang>("nl");
  const [heatingType, setHeatingTypeState] = useState<HeatingType>("floor");

  useEffect(() => {
    const detected = detectLang();
    setLang(detected);
    setLangState(detected);
    setHeatingTypeState(storedHeatingType());
    return startDashboard();
  }, []);

  useEffect(() => {
    storeHeatingType(heatingType);
    setHeatingType(heatingType);
  }, [heatingType]);

  useEffect(() => {
    setLang(lang);
    render();
  }, [lang]);

  return (
    <main>
      <header>
        <h1>{t("app.title", {}, lang)}</h1>
        <div className="header-right">
          <span className="meta" id="meta" />
          <LangToggle lang={lang} onChange={setLangState} />
        </div>
      </header>

      <section>
        <h2>{t("section.efficiency", {}, lang)}</h2>
        <div className="grid" id="summary" />
        <CopGuide lang={lang} heatingType={heatingType} onChange={setHeatingTypeState} />
      </section>

      <section>
        <h2>{t("section.tips", {}, lang)}</h2>
        <div className="card" id="tips" />
      </section>

      <section>
        <h2>{t("section.now", {}, lang)}</h2>
        <div className="card now" id="now" />
      </section>

      <section>
        <h2>{t("section.messages", {}, lang)}</h2>
        <div className="card">
          <PushControl lang={lang} />
          <div id="messages" />
        </div>
      </section>

      <section>
        <h2>{t("section.daily", {}, lang)}</h2>
        <div className="charts">
          <ChartCard id="chart-daily-power" title={t("chart.dailyPower.title", {}, lang)} note={t("chart.dailyPower.note", {}, lang)} />
          <ChartCard id="chart-daily-rod" title={t("chart.rod.title", {}, lang)} note={t("chart.rod.note", {}, lang)} />
          <ChartCard id="chart-daily-cop" title={t("chart.cop.title", {}, lang)} note={t("chart.cop.note", {}, lang)} />
          <ChartCard id="chart-scatter" title={t("chart.scatter.title", {}, lang)} note={t("chart.scatter.note", {}, lang)} />
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>{t("section.history", {}, lang)}</h2>
          <div className="range" id="range">
            <button data-days="1">{t("range.1", {}, lang)}</button>
            <button data-days="7">{t("range.7", {}, lang)}</button>
            <button data-days="30">{t("range.30", {}, lang)}</button>
            <button data-days="365">{t("range.365", {}, lang)}</button>
          </div>
        </div>
        <div className="charts">
          <ChartCard id="chart-temps" title={t("chart.temps.title", {}, lang)} note="°C" />
          <ChartCard id="chart-power" title={t("chart.power.title", {}, lang)} note={t("chart.power.note", {}, lang)} />
        </div>
      </section>

      <section>
        <h2>{t("section.monthly", {}, lang)}</h2>
        <div className="card table-wrap" id="monthly" />
        <details className="card" style={{ marginTop: 12 }}>
          <summary>{t("table.dailyToggle", {}, lang)}</summary>
          <div className="table-wrap" id="daily-table" />
        </details>
      </section>
    </main>
  );
}

function ChartCard({ id, title, note }: { id: string; title: string; note: string }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <p className="note">{note}</p>
      <div className="chart" id={id} />
    </div>
  );
}
