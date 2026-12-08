import { useMemo, useState } from "react";
import { summarizeFieldReview, type FieldReviewRow, type FieldReviewStatus } from "@/lib/admin/fieldObservationReview";
import { EDITOR_COLORS } from "../editorTheme";
import { errorNoteStyle, noteStyle, panelWrap } from "./panelStyles";

type Filter = "all" | "needsCheck" | "pending" | "unplaced";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "すべて" },
  { key: "needsCheck", label: "要確認" },
  { key: "pending", label: "未反映" },
  { key: "unplaced", label: "区画なし（新規）" },
];

const STATUS_LABEL: Record<FieldReviewStatus, string> = {
  needsCheck: "要確認",
  pending: "未反映",
  applied: "反映済み",
  unplaced: "区画なし",
  shared: "共有の場所",
};

const STATUS_CLASS: Record<FieldReviewStatus, string> = {
  needsCheck: "bg-red-50 text-red-700",
  pending: "bg-amber-50 text-amber-800",
  applied: "bg-green-50 text-green-700",
  unplaced: "bg-blue-50 text-blue-700",
  shared: "bg-nicchyo-base text-nicchyo-ink",
};

function matches(filter: Filter, row: FieldReviewRow): boolean {
  if (filter === "all") return true;
  if (filter === "pending") return row.status === "pending" || row.status === "unplaced" || row.status === "shared";
  return row.status === filter;
}

function detail(row: FieldReviewRow): string {
  if (row.status === "unplaced") return "出店者に区画がありません。先に区画を決めてから反映します";
  const storeNumber = row.recordedStoreNumber == null
    ? "記録した店番なし"
    : row.storeNumberMismatch ? `店番が違う（記録 ${row.recordedStoreNumber}）` : "店番は同じ";
  const distance = row.distanceM == null ? "" : `　／　いまの区画から約 ${Math.round(row.distanceM)}m ずれ`;
  return `${storeNumber}${distance}`;
}

/** 現場登録で記録した位置を、地図の区画と見比べる一覧。何も変更しない（反映は区画の詳細から行う） */
export function FieldObservationPanel({
  rows,
  unavailable,
  selectedVendorId,
  onSelect,
  onClose,
}: {
  rows: FieldReviewRow[];
  unavailable: boolean;
  selectedVendorId: string | null;
  onSelect: (row: FieldReviewRow) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const summary = useMemo(() => summarizeFieldReview(rows), [rows]);
  const visible = useMemo(() => rows.filter((row) => matches(filter, row)), [rows, filter]);

  return (
    <div style={panelWrap}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 900 }}>現場記録（確認用）</span>
        <button type="button" onClick={onClose} style={{ cursor: "pointer", fontSize: 12, color: EDITOR_COLORS.muted, background: "none", border: "none" }}>閉じる</button>
      </div>
      <p style={noteStyle}>現場登録で記録した位置を、地図の区画と見比べます。ここでは何も変更されません。</p>
      {unavailable && <p role="alert" style={errorNoteStyle}>現場の記録を読み込めませんでした。再読み込みしてください。</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 10 }}>
        {([["記録", summary.total], ["要確認", summary.needsCheck], ["未反映", summary.pending], ["反映済み", summary.applied]] as const).map(([name, value]) => (
          <div key={name} style={{ border: `1px solid ${EDITOR_COLORS.border}`, borderRadius: 10, padding: 8, textAlign: "center", fontSize: 11, color: EDITOR_COLORS.muted }}>
            <b style={{ display: "block", fontSize: 18, color: EDITOR_COLORS.ink }}>{value}</b>{name}
          </div>
        ))}
      </div>
      <div role="group" aria-label="絞り込み" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={filter === item.key}
            onClick={() => setFilter(item.key)}
            style={{
              fontSize: 12, borderRadius: 99, padding: "4px 10px", cursor: "pointer",
              border: `1px solid ${filter === item.key ? EDITOR_COLORS.accent : EDITOR_COLORS.border}`,
              background: filter === item.key ? EDITOR_COLORS.accentSoft : EDITOR_COLORS.surface,
              color: filter === item.key ? EDITOR_COLORS.accent : EDITOR_COLORS.ink,
              fontWeight: filter === item.key ? 700 : 400,
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p style={noteStyle}>{rows.length === 0 ? "現場の記録はまだありません。" : "この条件の記録はありません。"}</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {visible.map((row) => (
            <li key={row.vendorId}>
              <button
                type="button"
                onClick={() => onSelect(row)}
                aria-current={selectedVendorId === row.vendorId ? "true" : undefined}
                style={{
                  width: "100%", textAlign: "left", cursor: "pointer", borderRadius: 10, padding: 10,
                  border: `1px solid ${selectedVendorId === row.vendorId ? EDITOR_COLORS.accent : EDITOR_COLORS.border}`,
                  background: selectedVendorId === row.vendorId ? EDITOR_COLORS.accentSoft : EDITOR_COLORS.surface,
                }}
              >
                <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                  <span><b>{row.stallLabel ?? "区画なし"}</b>　{row.vendorName}</span>
                  <span className={STATUS_CLASS[row.status]} style={{ fontSize: 11, fontWeight: 700, borderRadius: 99, padding: "1px 8px", flex: "none" }}>{STATUS_LABEL[row.status]}</span>
                </span>
                <span style={{ ...noteStyle, display: "block", margin: "4px 0 0" }}>{detail(row)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p style={{ ...noteStyle, marginTop: 12 }}>行を選ぶと、その区画を地図で開きます。反映は、区画の詳細の「現場の位置を編集内容に追加」から行います。</p>
    </div>
  );
}
