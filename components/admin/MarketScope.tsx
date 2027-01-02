"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import type { Schedule } from "@/lib/market-schedule/dayPlan";
import type { ScheduleMarket } from "@/lib/market-schedule/adminTypes";
import { WEEKDAY_JA } from "@/lib/market/marketPick";
import { AdminField, AdminSelect } from "./AdminField";

type Scope = {
  /** 選んでいる市。null は未指定（場所のリンクならその場所の市、それ以外は既定の市を API が返す）。 */
  market: string | null;
  /** 読み込んだ予定の市を選択欄へ反映する。 */
  loaded: (data: Pick<Schedule, "market" | "markets">) => void;
  /** 保存中は市を切り替えさせない。 */
  lock: (busy: boolean) => void;
};

/**
 * 出店予定を扱う画面で共通の、市の選択。選んだ市は URL の `?market=` に残す。
 * 市を替えると中身を作り直すので、前の市の選択・入力・遅れて届いた応答は次の市に残らない。
 */
export function MarketScope({ children }: { children: (scope: Scope) => ReactNode }) {
  const [market, setMarket] = useState(() => typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("market"));
  const chosen = useRef(market);
  const [markets, setMarkets] = useState<ScheduleMarket[]>([]);
  const [shown, setShown] = useState("");
  const [locked, lock] = useState(false);

  function change(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("market", id);
    url.searchParams.delete("location");
    window.history.replaceState(window.history.state, "", url);
    chosen.current = id;
    setShown(id);
    setMarket(id);
  }
  function loaded(data: Pick<Schedule, "market" | "markets">) {
    if (chosen.current && chosen.current !== data.market.id) return;
    setMarkets(data.markets);
    setShown(data.market.id);
  }

  return <>
    {markets.length > 0 && <AdminField label="市">
      <AdminSelect value={shown} disabled={locked} onChange={(event) => change(event.target.value)}>
        {markets.map((item) => <option key={item.id} value={item.id}>{item.name}（{WEEKDAY_JA[item.weekday]}曜{item.is_public ? "" : "・非公開"}）</option>)}
      </AdminSelect>
    </AdminField>}
    <Fragment key={market ?? ""}>{children({ market, loaded, lock })}</Fragment>
  </>;
}
