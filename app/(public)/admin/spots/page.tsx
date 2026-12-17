"use client";

export const dynamic = "force-dynamic";

/**
 * イラスト管理
 *
 * 電停・駅・建物・お手洗い・休けい場所（map_landmarks）の一覧と編集。
 * マップ上の位置・アイコンサイズは「マップ編集」画面が担当し、ここでは
 * スポットカードとおでかけサポートで使う属性（種別・写真・タグ・路線・補足・
 * 外部リンク・常時表示・実測済み）を編集する。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, MapPin, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  AdminButton,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  AdminTabs,
  EmptyState,
  FilterChip,
  type AdminTab,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import PeopleIllustrationsPanel from "./PeopleIllustrationsPanel";
import { CATEGORY_LABEL, EMPTY_FORM, SpotForm, toForm, toPayload, type FormState } from "./SpotForm";
import { showToast } from "@/lib/admin/toast";
import { SPOT_CATEGORIES, type AdminSpot, type SpotCategory } from "@/lib/spots/adminSpot";
import type { SpotEnglish } from "@/lib/spots/translate";

const KIND_TABS: readonly AdminTab<"spot" | "person">[] = [
  { key: "spot", label: "スポット" },
  { key: "person", label: "人" },
];

function SpotsPanel() {
  const [spots, setSpots] = useState<AdminSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SpotCategory | "all">("all");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);

  const fetchSpots = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/spots");
      if (!res.ok) throw new Error("failed");
      const data = (await res.json()) as { spots: AdminSpot[] };
      setSpots(data.spots);
    } catch {
      showToast.error("スポットの取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSpots();
  }, [fetchSpots]);

  const visible = useMemo(
    () => (filter === "all" ? spots : spots.filter((s) => s.category === filter)),
    [filter, spots]
  );

  const startEdit = (spot: AdminSpot) => {
    setCreating(false);
    setEditingKey(spot.key);
    setForm(toForm(spot));
  };

  const startCreate = () => {
    setEditingKey(null);
    setCreating(true);
    setForm(EMPTY_FORM);
  };

  const cancel = () => {
    setEditingKey(null);
    setCreating(false);
  };

  /** 日本語の名前・説明を英語にする（サーバーで AI を呼ぶ）。結果は入力欄に入れるだけで、保存は「作成」「保存」を押したとき */
  const translateSpot = async () => {
    const startKey = form.key;
    setTranslating(true);
    try {
      const res = await fetch("/api/admin/spots/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, description: form.description }),
      });
      const data = (await res.json().catch(() => null)) as ({ error?: string } & Partial<SpotEnglish>) | null;
      if (!res.ok || !data?.nameEn) throw new Error(data?.error ?? "翻訳できませんでした");
      // 翻訳中に別のスポットへ切り替えられていたら、結果は捨てる（別のスポットに英語が入らないように）
      setForm((current) => current.key !== startKey ? current : {
        ...current,
        name_en: data.nameEn ?? "",
        description_en: data.descriptionEn ?? "",
      });
      showToast.success("英語の案を入れました。確認してから保存してください");
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "翻訳できませんでした");
    } finally {
      setTranslating(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/spots", {
        method: creating ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        // アイコンの大きさはマップ編集が持つ。作成時だけ既定値を送り、保存では触らない
        body: JSON.stringify(creating ? { ...toPayload(form), width_px: 40, height_px: 40 } : toPayload(form)),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "failed");
      }
      showToast.success(creating ? `「${form.name}」を作成しました` : `「${form.name}」を保存しました`);
      cancel();
      void fetchSpots();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (spot: AdminSpot) => {
    setConfirmingKey(null);
    try {
      const res = await fetch(`/api/admin/spots?key=${encodeURIComponent(spot.key)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "failed");
      }
      showToast.success(`「${spot.name}」を削除しました`);
      void fetchSpots();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "削除に失敗しました");
    }
  };

  const renderForm = (isNew: boolean) => (
    <SpotForm
      form={form}
      setForm={setForm}
      isNew={isNew}
      saving={saving}
      translating={translating}
      onTranslate={() => void translateSpot()}
      onSave={() => void save()}
      onCancel={cancel}
    />
  );

  return (
    <AdminSection
      title="スポット"
      description="電停・駅・建物・お手洗い・休けい場所の情報（写真・タグ・路線・補足）を編集します。マップ上の位置とアイコンの大きさは「マップ編集」で調整してください。"
      actions={
        <AdminButton icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={startCreate}>
          スポットを追加
        </AdminButton>
      }
    >
      {/*
        restore_map_layout_snapshot は「スナップショットに無い key を削除する」仕様のため、
        ここで追加したスポットは、それより前に保存されたスナップショットへ復元すると消える。
        既存関数の仕様の帰結だが、運用中に気づけないと復旧できないので画面に出しておく。
      */}
      <AdminNotice tone="warning">
        ここで追加したスポットは「マップ編集」のスナップショットに含まれます。
        追加より前に保存されたスナップショットへ復元すると、そのスポットは削除されるためご注意ください。
      </AdminNotice>

      <div role="group" aria-label="種別で絞り込む" className="flex flex-wrap items-center gap-2">
        {(["all", ...SPOT_CATEGORIES] as const).map((c) => (
          <FilterChip key={c} active={filter === c} onClick={() => setFilter(c)}>
            {c === "all" ? `すべて（${spots.length}）` : `${CATEGORY_LABEL[c]}（${spots.filter((s) => s.category === c).length}）`}
          </FilterChip>
        ))}
      </div>

      {creating && <AdminPanel title="スポットを追加">{renderForm(true)}</AdminPanel>}

      {loading ? (
        <AdminPanel>
          <AdminLoadingState />
        </AdminPanel>
      ) : visible.length === 0 ? (
        <AdminPanel>
          <EmptyState icon={MapPin} title="スポットがありません" />
        </AdminPanel>
      ) : (
        <AdminPanel padding="none">
          <ul className="divide-y divide-line" aria-label="スポットの一覧">
            {visible.map((spot) =>
              editingKey === spot.key ? (
                <li key={spot.key} className="bg-nicchyo-ink/[0.02] p-5">
                  {renderForm(false)}
                </li>
              ) : (
                <li key={spot.key} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={spot.image_url} alt="" className="h-9 w-9 shrink-0 object-contain" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-nicchyo-ink">{spot.name}</span>
                      <Badge variant="neutral">{CATEGORY_LABEL[spot.category]}</Badge>
                      {spot.photo_url && (
                        <Badge variant="info">
                          <Camera className="h-3 w-3" aria-hidden="true" />
                          写真あり
                        </Badge>
                      )}
                      {!spot.show_on_map && <Badge variant="neutral">案内時のみ表示</Badge>}
                      {!spot.verified && <Badge variant="warning">座標未確認</Badge>}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-nicchyo-ink/70">
                      {spot.key}
                      {spot.tags.length > 0 && ` ・ ${spot.tags.join(" / ")}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <AdminButton size="sm" onClick={() => startEdit(spot)}>
                      編集
                    </AdminButton>
                    {confirmingKey === spot.key ? (
                      <>
                        <AdminButton size="sm" onClick={() => setConfirmingKey(null)}>
                          やめる
                        </AdminButton>
                        <AdminButton size="sm" variant="danger" onClick={() => void remove(spot)}>
                          削除する
                        </AdminButton>
                      </>
                    ) : (
                      <AdminButton size="sm" variant="dangerSecondary" onClick={() => setConfirmingKey(spot.key)}>
                        削除
                      </AdminButton>
                    )}
                  </div>
                </li>
              )
            )}
          </ul>
        </AdminPanel>
      )}
    </AdminSection>
  );
}

export default function AdminIllustrationsPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();
  const [kind, setKind] = useState<"spot" | "person">("spot");

  useEffect(() => {
    if (!isLoading && !permissions.isAdmin) router.push("/");
  }, [isLoading, permissions.isAdmin, router]);

  return (
    <AdminPage
      title="イラスト管理"
      width="list"
      tabs={<AdminTabs tabs={KIND_TABS} value={kind} onChange={setKind} ariaLabel="イラストの種類" />}
    >
      {permissions.isAdmin && (
        <div role="tabpanel" aria-label={kind === "person" ? "人" : "スポット"} className="space-y-8">
          {kind === "person" ? <PeopleIllustrationsPanel /> : <SpotsPanel />}
        </div>
      )}
    </AdminPage>
  );
}
