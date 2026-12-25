"use client";
import { notifyCategoriesUpdated } from "@/lib/categories/CategoryContext";

export const dynamic = "force-dynamic";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { Languages, Pencil, Plus, Tags, Trash2 } from "lucide-react";
import {
  AdminActions,
  AdminButton,
  AdminField,
  AdminInput,
  AdminList,
  AdminLoadingState,
  AdminPage,
  AdminPanel,
  AdminSection,
  EmptyState,
} from "@/components/admin";
import { showToast } from "@/lib/admin/toast";
import { Badge } from "@/components/ui";
import type { Category } from "@/app/api/admin/categories/route";

export default function AdminCategoriesPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [newNameEn, setNewNameEn] = useState("");
  const [translating, setTranslating] = useState<"new" | "edit" | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** 編集の切り替え（別のカテゴリを開く・やめる・保存する）のたびに進める。翻訳の結果が別の編集に紛れ込むのを防ぐ */
  const editSessionRef = useRef(0);
  /** 追加フォームの世代。追加を押す・日本語名を書き換えるたびに進め、古い翻訳の結果が追加フォームに入らないようにする */
  const newSessionRef = useRef(0);
  const [editName, setEditName] = useState("");
  const [editNameEn, setEditNameEn] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isAdmin) {
      router.push("/");
    }
  }, [isLoading, permissions.isAdmin, router]);

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/categories");
      if (!res.ok) throw new Error("failed");
      const data = await res.json() as { categories: Category[] };
      setCategories(data.categories);
    } catch {
      showToast.error("カテゴリの取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!permissions.isAdmin) return;
    void fetchCategories();
  }, [fetchCategories, permissions.isAdmin]);

  /** 日本語名を英語名にする（サーバーで AI を呼ぶ）。結果は入力欄に入れるだけで、保存は「追加」「保存」を押したとき */
  const translateName = async (target: "new" | "edit", name: string, apply: (nameEn: string) => void) => {
    if (!name.trim()) return;
    const sessionRef = target === "new" ? newSessionRef : editSessionRef;
    const session = sessionRef.current;
    setTranslating(target);
    try {
      const res = await fetch("/api/admin/categories/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => null) as { nameEn?: string; error?: string } | null;
      if (!res.ok || !data?.nameEn) throw new Error(data?.error ?? "翻訳できませんでした");
      // 翻訳中に別のカテゴリを開いた・編集をやめたときは、結果を捨てる（別のカテゴリに英語名が入らないように）
      if (session !== sessionRef.current) return;
      apply(data.nameEn);
      showToast.success("英語名の案を入れました。確認してから保存してください");
    } catch (e) {
      if (session === sessionRef.current) showToast.error(e instanceof Error ? e.message : "翻訳できませんでした");
    } finally {
      // 別の編集に切り替わっていたら、その編集のボタン状態は触らない
      if (session === sessionRef.current) setTranslating(null);
    }
  };

  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) return;
    newSessionRef.current += 1;
    setTranslating((current) => (current === "new" ? null : current));
    setAdding(true);
    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, nameEn: newNameEn }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "failed");
      }
      showToast.success(`「${name}」を追加しました`);
      setNewName("");
      notifyCategoriesUpdated();
      setNewNameEn("");
      void fetchCategories();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "追加に失敗しました");
    } finally {
      setAdding(false);
    }
  };

  const handleEdit = (cat: Category) => {
    editSessionRef.current += 1;
    setTranslating((current) => (current === "edit" ? null : current));
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditNameEn(cat.name_en ?? "");
  };

  const cancelEdit = () => {
    editSessionRef.current += 1;
    setTranslating((current) => (current === "edit" ? null : current));
    setEditingId(null);
  };

  const handleSave = async (id: string) => {
    const name = editName.trim();
    if (!name) return;
    const original = categories.find((category) => category.id === id);
    if (original && original.name !== name && original.name_en && original.name_en === editNameEn.trim() &&
      !window.confirm("日本語名が変わりましたが、英語名は変更されていません。このまま保存しますか？")) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, nameEn: editNameEn }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "failed");
      }
      showToast.success("カテゴリ名を更新しました");
      cancelEdit();
      notifyCategoriesUpdated();
      void fetchCategories();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "更新に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    setConfirmingId(null);
    setDeletingId(cat.id);
    try {
      const res = await fetch(`/api/admin/categories/${cat.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "failed");
      }
      showToast.success(`「${cat.name}」を削除しました`);
      notifyCategoriesUpdated();
      void fetchCategories();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "削除に失敗しました");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AdminPage title="カテゴリ管理">
      {/* カテゴリ追加（日本語名と英語名を同時に入れる） */}
      <AdminPanel
        as="section"
        title="カテゴリを追加"
        footer={
          <AdminButton
            variant={editingId ? "secondary" : "primary"}
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleAdd()}
            disabled={!newName.trim()}
            loading={adding}
            loadingText="追加中..."
          >
            追加
          </AdminButton>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <AdminField label="日本語名">
            <AdminInput
              id="catNameJa"
              type="text"
              lang="ja"
              value={newName}
              onChange={(e) => {
                newSessionRef.current += 1;
                setTranslating((current) => (current === "new" ? null : current));
                setNewName(e.target.value);
              }}
              onKeyDown={(e) => e.key === "Enter" && void handleAdd()}
              placeholder="新しいカテゴリ名"
              maxLength={50}
            />
          </AdminField>
          <div className="flex items-end gap-2">
            <AdminField label="English name（英語名）" className="min-w-0 flex-1">
              <AdminInput
                id="catNameEn"
                type="text"
                lang="en"
                value={newNameEn}
                onChange={(e) => setNewNameEn(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleAdd()}
                placeholder="例: Food"
                maxLength={100}
              />
            </AdminField>
            <AdminButton
              size="sm"
              icon={<Languages className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void translateName("new", newName, setNewNameEn)}
              disabled={!newName.trim() || translating !== null}
              loading={translating === "new"}
              loadingText="翻訳中..."
            >
              AIで英訳
            </AdminButton>
          </div>
        </div>
        <p className="mt-3 text-xs text-nicchyo-ink/70">
          英語名は空でも追加できます。空のあいだは、英語の画面でも日本語名のまま出ます。
        </p>
      </AdminPanel>

      {/* カテゴリ一覧 */}
      <AdminSection
        title="カテゴリ一覧"
        description={`全 ${categories.length} カテゴリ　※削除は関連商品への影響を確認してから行ってください`}
      >
        {loading ? (
          <AdminLoadingState />
        ) : categories.length === 0 ? (
          <AdminPanel>
            <EmptyState icon={Tags} title="カテゴリがありません" />
          </AdminPanel>
        ) : (
          <AdminPanel padding="none">
            <AdminList label="カテゴリの一覧">
              {categories.map((cat) => (
                <li key={cat.id} className="px-5 py-3">
                  {editingId === cat.id ? (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <AdminField label="日本語名">
                          <AdminInput
                            type="text"
                            lang="ja"
                            value={editName}
                            onChange={(e) => {
                              editSessionRef.current += 1;
                              setTranslating((current) => (current === "edit" ? null : current));
                              setEditName(e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleSave(cat.id);
                              if (e.key === "Escape") cancelEdit();
                            }}
                            maxLength={50}
                            autoFocus
                          />
                        </AdminField>
                        <div className="flex items-end gap-2">
                          <AdminField label="English name（英語名）" className="min-w-0 flex-1">
                            <AdminInput
                              type="text"
                              lang="en"
                              placeholder="English name"
                              value={editNameEn}
                              onChange={(e) => setEditNameEn(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") void handleSave(cat.id);
                                if (e.key === "Escape") cancelEdit();
                              }}
                              maxLength={100}
                            />
                          </AdminField>
                          <AdminButton
                            size="sm"
                            icon={<Languages className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => void translateName("edit", editName, setEditNameEn)}
                            disabled={!editName.trim() || translating !== null}
                            loading={translating === "edit"}
                            loadingText="翻訳中..."
                          >
                            AIで英訳
                          </AdminButton>
                        </div>
                      </div>
                      <AdminActions>
                        <AdminButton size="sm" onClick={() => cancelEdit()}>
                          キャンセル
                        </AdminButton>
                        <AdminButton
                          size="sm"
                          variant="primary"
                          onClick={() => void handleSave(cat.id)}
                          disabled={!editName.trim() || translating !== null}
                          loading={saving}
                          loadingText="保存中..."
                        >
                          保存
                        </AdminButton>
                      </AdminActions>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-nicchyo-ink">
                        <span lang="ja">{cat.name}</span>
                        {cat.name_en ? (
                          <span lang="en" className="font-normal text-nicchyo-ink/70">{cat.name_en}</span>
                        ) : (
                          <Badge variant="neutral">英語名なし</Badge>
                        )}
                      </span>
                      <AdminActions>
                        <AdminButton
                          size="sm"
                          icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => handleEdit(cat)}
                        >
                          編集
                        </AdminButton>
                        {confirmingId === cat.id ? (
                          <>
                            <span className="text-xs font-semibold text-status-critical-fg">本当に削除しますか？</span>
                            <AdminButton size="sm" onClick={() => setConfirmingId(null)}>
                              キャンセル
                            </AdminButton>
                            <AdminButton
                              size="sm"
                              variant="danger"
                              onClick={() => void handleDelete(cat)}
                              loading={deletingId === cat.id}
                              loadingText="削除中..."
                            >
                              削除する
                            </AdminButton>
                          </>
                        ) : (
                          <AdminButton
                            size="sm"
                            variant="dangerSecondary"
                            icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setConfirmingId(cat.id)}
                            loading={deletingId === cat.id}
                          >
                            削除
                          </AdminButton>
                        )}
                      </AdminActions>
                    </div>
                  )}
                </li>
              ))}
            </AdminList>
          </AdminPanel>
        )}
      </AdminSection>
    </AdminPage>
  );
}
