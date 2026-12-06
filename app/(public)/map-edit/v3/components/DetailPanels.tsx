"use client";

import type { EditableLandmark, EditableRoad, RoadKind } from "../types";
import { ROAD_KIND_LABELS } from "../types";
import { roadMarketIds, setPrimaryRoadMarket, toggleRoadMarket } from "../roadMarkets";
import { buttonStyle, dangerButtonStyle, inputStyle, label, panelWrap } from "./panelStyles";

/** 道の一覧。何も選んでいないときと、道を選んでいるときに右パネルの上に出す */
export function RoadListPanel({
  roads,
  selectedRoadId,
  search,
  onSelectRoad,
}: {
  roads: EditableRoad[];
  selectedRoadId: string | null;
  search: string;
  onSelectRoad: (roadId: string) => void;
}) {
  const q = search.trim().toLowerCase();
  const list = roads.filter((r) => !q || r.name.toLowerCase().includes(q));

  return (
    <div style={panelWrap}>
      <span style={label}>道の一覧（{list.length}）</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 160, overflowY: "auto" }}>
        {list.map((r) => (
          <span
            key={r.id}
            onClick={() => onSelectRoad(r.id)}
            style={{
              padding: "7px 10px",
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
              background: selectedRoadId === r.id ? "#FFF3DA" : "transparent",
              color: selectedRoadId === r.id ? "#92400E" : "#57503F",
            }}
          >
            {r.name}（{ROAD_KIND_LABELS[r.kind]}）
          </span>
        ))}
      </div>
    </div>
  );
}

/** 道の上に空きの出店場所（丸いマーカー）を1つ追加する。出店者は後から丸に結び付ける */
function PlaceAddButton({ onAddPlace }: { onAddPlace: () => boolean }) {
  return (
    <div style={{ marginTop: 12 }}>
      <span style={label}>出店場所（丸いマーカー）</span>
      <button type="button" style={buttonStyle} onClick={() => onAddPlace()}>
        この道に出店場所を追加
      </button>
    </div>
  );
}

export function RoadDetailPanel({
  road,
  onAddPlace,
  onNameChange,
  onKindChange,
  markets,
  onMarketsChange,
  onWiderClick,
  onNarrowerClick,
  onDelete,
  shopCountOnRoad,
}: {
  road: EditableRoad;
  onNameChange: (value: string) => void;
  onKindChange: (kind: RoadKind) => void;
  markets: { id: string; slug: string; name: string }[];
  /** 使う市（複数）か主の市を変えたときに、道の市の項目をまとめて渡す */
  onMarketsChange: (patch: { marketId: string; marketIds: string[] }) => void;
  onWiderClick: () => void;
  onNarrowerClick: () => void;
  onDelete: () => void;
  shopCountOnRoad: (roadId: string) => number;
  /** 空きの出店場所を、この道に1つ追加する */
  onAddPlace?: () => boolean;
}) {
  return (
    <div style={panelWrap}>
      <p style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 900 }}>{road.name}</p>

      <span style={label}>名称</span>
      <input value={road.name} onChange={(e) => onNameChange(e.target.value)} style={inputStyle} />

      <span style={label}>種別</span>
      <select
        value={road.kind}
        onChange={(e) => onKindChange(e.target.value as RoadKind)}
        style={inputStyle}
      >
        {(Object.keys(ROAD_KIND_LABELS) as RoadKind[]).map((kind) => (
          <option key={kind} value={kind}>
            {ROAD_KIND_LABELS[kind]}
          </option>
        ))}
      </select>

      {onAddPlace && <PlaceAddButton onAddPlace={onAddPlace} />}

      {markets.length > 1 && (() => {
        const nichiyoId = markets.find((market) => market.slug === "nichiyo")?.id ?? "";
        const primaryId = road.marketId ?? nichiyoId;
        const usedIds = roadMarketIds(road, nichiyoId);
        const hasShops = shopCountOnRoad(road.id) > 0;
        return (
          <div>
            <span style={label}>使われる市（複数選べます）</span>
            {markets.map((market) => {
              const checked = usedIds.includes(market.id);
              return (
                <label key={market.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: 4 }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    // 店舗が乗っている道からは市を外せない（保存でも止める）。主の市は主の変更で外す
                    disabled={checked && (hasShops || market.id === primaryId)}
                    onChange={(event) => {
                      const next = toggleRoadMarket(road, market.id, event.target.checked, nichiyoId);
                      if (next) onMarketsChange(next);
                    }}
                  />
                  {market.name}
                </label>
              );
            })}
            <label style={label}>
              主の市（道の色・表示に使う）
              <select
                value={primaryId}
                onChange={(event) => onMarketsChange(setPrimaryRoadMarket(road, event.target.value, nichiyoId))}
                disabled={hasShops}
                style={inputStyle}
              >
                {markets
                  .filter((market) => usedIds.includes(market.id))
                  .map((market) => <option key={market.id} value={market.id}>{market.name}</option>)}
              </select>
            </label>
          </div>
        );
      })()}

      <span style={label}>道幅（{road.widthMeters}m）</span>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <span onClick={onNarrowerClick} style={buttonStyle}>
          － 狭く
        </span>
        <span onClick={onWiderClick} style={buttonStyle}>
          ＋ 広く
        </span>
      </div>

      <p style={{ fontSize: 11.5, color: "#9A8A6A", margin: "0 0 12px" }}>
        地図上の点はドラッグで移動、ダブルクリックで削除、線の中点クリックで追加できます。
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <span onClick={onDelete} style={dangerButtonStyle}>
          道を削除
        </span>
      </div>

    </div>
  );
}

export function LandmarkDetailPanel({
  landmark,
  onNameChange,
  onDescriptionChange,
  onDelete,
}: {
  landmark: EditableLandmark | null;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onDelete: () => void;
}) {
  if (!landmark) {
    return (
      <div style={panelWrap}>
        <p style={{ fontSize: 12.5, color: "#9A8A6A", margin: 0 }}>
          建物を選択してください。（地図上でドラッグして移動できます）
        </p>
      </div>
    );
  }

  return (
    <div style={panelWrap}>
      <p style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 900 }}>{landmark.name}</p>

      <span style={label}>名称</span>
      <input value={landmark.name} onChange={(e) => onNameChange(e.target.value)} style={inputStyle} />

      <span style={label}>説明</span>
      <textarea
        value={landmark.description}
        onChange={(e) => onDescriptionChange(e.target.value)}
        rows={3}
        style={{ ...inputStyle, resize: "vertical" }}
      />

      <span onClick={onDelete} style={dangerButtonStyle}>
        建物を削除
      </span>
    </div>
  );
}
