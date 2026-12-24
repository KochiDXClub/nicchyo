"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GitCompare, History, Languages, RotateCcw } from "lucide-react";
import {
  AdminActions,
  AdminButton,
  AdminField,
  AdminInput,
  AdminList,
  AdminListItem,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  AdminTextarea,
  EmptyState,
  FilterChip,
} from "@/components/admin";
import labels from "@/content/site-copy/labels.json";
import enTexts from "@/content/i18n/en.json";
import { DEFAULT_SITE_COPY, faqEnglishKey } from "@/lib/site-copy/content";
import type { SiteCopy, SiteCopyKey, SiteEnglishKey } from "@/lib/site-copy/content";
import { initialFaqEnglish } from "@/lib/site-copy/faqEnglish";
import { chunkSiteCopyItems } from "@/lib/site-copy/translate";

type History = { id: number; content: SiteCopy; published_at: string; published_by: string | null };
type Data = { draft: SiteCopy; published: SiteCopy; revision: number; history: History[] };
type Lang = "ja" | "en";

const SECTIONS: [string, string][] = [["faq.", "FAQページ"], ["about.", "紹介ページ"], ["mapIntro.", "マップ案内"], ["landing.", "トップページ"], ["support.", "協賛・ご支援"], ["supporters.", "支援者一覧"], ["story.", "近況"], ["faq-items", "質問と回答"]];
const FAQ_FIELDS = [["q", "質問"], ["a", "回答"]] as const;

/** 選んだ区分の英語の欄。質問と回答も、ほかの文言と同じ形（キー・日本語の原文・初期の英訳）にそろえる */
function englishFields(copy: SiteCopy, section: string): { key: SiteEnglishKey; label: string; japanese: string; initial?: string }[] {
  if (section === "faq-items") {
    return copy.faq.flatMap((item) => FAQ_FIELDS.map(([field, label]) => ({ key: faqEnglishKey(item.id, field), label, japanese: item[field], initial: initialFaqEnglish(item, field) })));
  }
  return (Object.keys(copy.texts) as SiteCopyKey[]).filter((key) => key.startsWith(section))
    .map((key) => ({ key, label: labels[key as keyof typeof labels] ?? key, japanese: copy.texts[key], initial: enTexts[key as keyof typeof enTexts] }));
}

/** 英訳の欄の値。空欄は英訳を消す（来訪者には、初期の英訳があればそれ、無ければ日本語が出る） */
function setEnglish(copy: SiteCopy, key: SiteEnglishKey, source: string, value: string): SiteCopy {
  const texts = { ...(copy.en?.texts ?? {}) };
  if (value.trim() === "") delete texts[key];
  else texts[key] = { text: value, source };
  return { ...copy, en: { texts } };
}

export default function SiteCopyAdminPage() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [copy, setCopy] = useState<SiteCopy | null>(null);
  const [section, setSection] = useState("faq.");
  const [lang, setLang] = useState<Lang>("ja");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/site-copy", { cache: "no-store" });
      if (!res.ok) throw new Error("文言を読み込めませんでした。データベースの設定を確認してください。");
      const result: Data = await res.json(); setData(result); setCopy(result.draft); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "読み込みに失敗しました"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(publish: boolean) {
    if (!copy || !data) return;
    if (publish && !window.confirm("この内容をサイトに公開します。よろしいですか？")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await fetch("/api/admin/site-copy", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: copy, revision: data.revision, publish }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? "保存できませんでした");
      await load(); setMessage(publish ? "公開しました。" : "下書きを保存しました。"); setPreview(false);
      // 公開後は、この画面から遷移した先でも新しい版が出るよう、レイアウトの文言を読み直す（遷移で文言が古いまま残るのを防ぐ）
      if (publish) router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "保存できませんでした"); }
    finally { setBusy(false); }
  }

  /** 選んだ区分の日本語を、AI で英訳して英語の欄に入れる。保存はしない（確認・直してから保存する） */
  async function translateSection() {
    if (!copy) return;
    const items = englishFields(copy, section)
      .filter(({ japanese }) => japanese.trim() !== "")
      .map(({ key, japanese }) => ({ key, text: japanese }));
    if (items.length === 0) return;
    setBusy(true); setError(""); setMessage("");
    let next = copy;
    let count = 0;
    try {
      // 件数・文字数の上限に合わせて分けて送る（区分によっては上限を超えるため）
      for (const chunk of chunkSiteCopyItems(items)) {
        const res = await fetch("/api/admin/site-copy/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: chunk }) });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error ?? "翻訳できませんでした");
        const translations = result.translations as Record<string, string>;
        for (const { key, text } of chunk) if (translations[key]) next = setEnglish(next, key as SiteEnglishKey, text, translations[key]);
        count += Object.keys(translations).length;
      }
      setMessage(`${count}件の英訳案を入れました。確認して直してから、下書き保存または公開してください。`);
    } catch (e) { setError(e instanceof Error ? e.message : "翻訳できませんでした"); }
    finally { setCopy(next); setBusy(false); }
  }

  const sectionKeys = copy ? Object.keys(copy.texts).filter((key) => key.startsWith(section)) : [];
  const englishChanged = (key: SiteEnglishKey) => JSON.stringify(copy?.en?.texts[key]) !== JSON.stringify(data?.published.en?.texts[key]);

  return <AdminPage
    title="サイト文言"
    width="form"
    description="FAQ・紹介ページ・マップ案内・トップページの文言を編集できます。保存した下書きは公開されません。"
  >
    {error && <AdminNotice tone="critical" announce="assertive">{error}</AdminNotice>}
    {message && <AdminNotice tone="success" announce="polite">{message}</AdminNotice>}
    {!copy || !data ? (!error && <AdminLoadingState />) : <>
      <AdminSection title="編集する文言">
        <div className="flex flex-wrap gap-2" role="group" aria-label="編集する言語">
          {(["ja", "en"] as Lang[]).map((code) => <FilterChip key={code} active={lang === code} onClick={() => setLang(code)}>{code === "ja" ? "日本語" : "English"}</FilterChip>)}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="編集する区分">{SECTIONS.map(([id, label]) => <FilterChip key={id} active={section === id} onClick={() => setSection(id)}>{label}</FilterChip>)}</div>
        {lang === "ja" ? <p className="text-sm text-nicchyo-ink/70">日本語を変更すると、その英訳は使われず英語ページにも日本語が表示されます。英語の欄で英訳を直すと、英語に戻ります。HTMLは使用できません。</p>
          : <p className="text-sm text-nicchyo-ink/70">英語の欄は、英訳を書いたときの日本語と一緒に保存されます。日本語を変えたあとに英訳を直さないと、その文言は日本語のまま表示されます。空欄は初期の英訳（あれば）か日本語を表示します。</p>}
        {lang === "en" && <div className="flex flex-wrap items-center gap-3"><AdminButton icon={<Languages className="h-4 w-4" aria-hidden="true" />} disabled={busy} onClick={() => void translateSection()}>この区分の日本語をAIで英訳</AdminButton><span className="text-xs text-nicchyo-ink/70">英訳は入力欄に入るだけで、保存されません。</span></div>}
        <fieldset disabled={busy} className="space-y-4">
          {lang === "ja" && section !== "faq-items" && sectionKeys.map((key) => <AdminPanel key={key}>
            <AdminField label={labels[key as keyof typeof labels] ?? key} hint={<span className="break-all">{key}</span>}>
              <AdminTextarea value={copy.texts[key as SiteCopyKey]} onChange={e => setCopy({ ...copy, texts: { ...copy.texts, [key]: e.target.value } })} rows={copy.texts[key as SiteCopyKey].length > 80 ? 4 : 2} />
            </AdminField>
          </AdminPanel>)}
          {lang === "en" && englishFields(copy, section).map(({ key, label, japanese, initial }) => {
            const entry = copy.en?.texts[key];
            const stale = !!entry && entry.source !== japanese;
            const sourceId = `site-copy-source-${key}`;
            const staleId = `site-copy-stale-${key}`;
            return <AdminPanel key={key}>
              <div className="space-y-2">
                <p id={sourceId} className="rounded-btn bg-nicchyo-base px-3 py-2 text-xs text-nicchyo-ink/80">日本語：{japanese || "（空欄）"}</p>
                {stale && <p id={staleId} className="text-xs font-bold text-status-critical-fg">日本語を変更したため、この英訳は使われていません（英語ページは日本語）。英訳を直してください。</p>}
                <AdminField label={label} hint={<span className="break-all">{key}</span>}>
                  <AdminTextarea aria-describedby={stale ? `${sourceId} ${staleId}` : sourceId} value={entry?.text ?? ""} placeholder={initial ?? "（英訳なし：日本語を表示）"} onChange={e => setCopy(setEnglish(copy, key, japanese, e.target.value))} rows={japanese.length > 80 ? 4 : 2} />
                </AdminField>
              </div>
            </AdminPanel>;
          })}
          {lang === "ja" && section === "faq-items" && copy.faq.map((item,index) => <AdminPanel key={item.id}>
            <div className="space-y-3">
              <p className="text-xs text-nicchyo-ink/70">{item.id} / {item.category}</p>
              <AdminField label="質問"><AdminInput value={item.q} onChange={e => setCopy({ ...copy, faq: copy.faq.map((entry,i) => i === index ? { ...entry, q: e.target.value } : entry) })} /></AdminField>
              <AdminField label="回答"><AdminTextarea value={item.a} onChange={e => setCopy({ ...copy, faq: copy.faq.map((entry,i) => i === index ? { ...entry, a: e.target.value } : entry) })} rows={4} /></AdminField>
            </div>
          </AdminPanel>)}
        </fieldset>
        <AdminActions align="start">
          <AdminButton disabled={busy} onClick={() => void save(false)}>下書き保存</AdminButton>
          <AdminButton icon={<GitCompare className="h-4 w-4" aria-hidden="true" />} onClick={() => setPreview(!preview)}>公開前の差分を確認</AdminButton>
        </AdminActions>
      </AdminSection>
      {preview && <AdminPanel
        as="section"
        title="公開前の確認"
        footer={<AdminButton variant="primary" disabled={busy} onClick={() => void save(true)}>この内容を公開</AdminButton>}
      >
        <div className="space-y-2">
          {Object.entries(copy.texts).filter(([k,v]) => data.published.texts[k as SiteCopyKey] !== v).map(([k,v]) => <div key={k} className="border-t border-line pt-2 text-sm text-nicchyo-ink first:border-t-0 first:pt-0"><p className="text-xs text-nicchyo-ink/70">{k}</p><p>現在：{data.published.texts[k as SiteCopyKey]}</p><p>変更後：{v}</p></div>)}
          {[...new Set([...Object.keys(data.published.en?.texts ?? {}), ...Object.keys(copy.en?.texts ?? {})] as SiteEnglishKey[])].filter(englishChanged).map(k => <div key={`en-${k}`} className="border-t border-line pt-2 text-sm text-nicchyo-ink first:border-t-0 first:pt-0"><p className="text-xs text-nicchyo-ink/70">{k}（English）</p><p>現在：{data.published.en?.texts[k]?.text ?? "（英訳なし）"}</p><p>変更後：{copy.en?.texts[k]?.text ?? "（英訳なし）"}</p></div>)}
          {JSON.stringify(copy.faq) !== JSON.stringify(data.published.faq) && <div className="border-t border-line pt-2 text-sm text-nicchyo-ink first:border-t-0 first:pt-0"><p className="font-bold">質問と回答の変更後</p>{copy.faq.filter((item, index) => JSON.stringify(item) !== JSON.stringify(data.published.faq[index])).map(item => <div key={item.id} className="mt-2 whitespace-pre-line"><p className="font-bold">変更前</p><p>Q. {data.published.faq.find(old => old.id === item.id)?.q ?? "（なし）"}<br />A. {data.published.faq.find(old => old.id === item.id)?.a ?? "（なし）"}</p><p className="mt-1 font-bold">変更後</p><p>Q. {item.q}<br />A. {item.a}</p></div>)}</div>}
        </div>
      </AdminPanel>}
      <AdminSection
        title="公開履歴"
        actions={<AdminButton size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />} onClick={() => { setCopy({ ...DEFAULT_SITE_COPY, en: copy.en }); setMessage("初期値を編集欄に読み込みました（英訳は残しています）。公開するには差分を確認してください。"); }}>初期値を読み込む</AdminButton>}
      >
        {data.history.length === 0 ? <AdminPanel><EmptyState icon={History} title="公開履歴はまだありません。" /></AdminPanel>
          : <AdminPanel padding="none"><AdminList label="公開履歴">{data.history.map(item => <AdminListItem key={item.id} title={`${new Date(item.published_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}（${item.published_by ?? "不明"}）`} trailing={<AdminButton size="sm" onClick={() => { setCopy(item.content); setMessage("過去の版を編集欄に読み込みました。公開するには差分を確認してください。"); }}>この版を読み込む</AdminButton>} />)}</AdminList></AdminPanel>}
      </AdminSection>
    </>}
  </AdminPage>;
}
