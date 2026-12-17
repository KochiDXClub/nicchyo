"use client";

export const dynamic = "force-dynamic";

/**
 * AIプロンプト編集
 *
 * 「にちよさん」の会話ルール・内容ルール・キャラの人格・今週のメモを、
 * コードを触らずに運営が調整するための画面。
 *
 * 編集できるのは lib/grandma/prompts/promptKeys.ts の AI_PROMPT_DEFS に
 * 載っているものだけ。出力ルール（JSONスキーマと対の契約）は載せていないので、
 * ここから相談機能を壊すことはできない。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  AdminActions,
  AdminButton,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  AdminTextarea,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { showToast } from "@/lib/admin/toast";
import {
  AI_PROMPT_DEFS,
  DEFAULT_AI_PROMPTS,
  validateAiPromptBody,
  type AiPromptDef,
  type AiPromptKey,
  type AiPromptSet,
} from "@/lib/grandma/prompts/promptKeys";
import { PromptPreview } from "./components/PromptPreview";
import { PromptHistory } from "./components/PromptHistory";
import { ModelSettings } from "./components/ModelSettings";
import { ModelPlayground } from "./components/ModelPlayground";
import { ConversationSettings } from "./components/ConversationSettings";

const GROUP_LABELS: Record<AiPromptDef["group"], { title: string; description: string }> = {
  weekly: {
    title: "今週のメモ",
    description:
      "その週だけAIに教えたいこと。日曜市が終わったら消す運用でかまいません。",
  },
  rules: {
    title: "会話のルール",
    description:
      "話し方の濃さや、答え方の方針。ここを直すと、にちよさんたちの返事の雰囲気が変わります。",
  },
  characters: {
    title: "キャラクター",
    description: "4人それぞれの性格と話し方。",
  },
};

const GROUP_ORDER: AiPromptDef["group"][] = ["weekly", "rules", "characters"];

const REJECT_MESSAGES: Record<string, string> = {
  too_long: "長すぎます",
  empty: "空にはできません",
  not_string: "入力の形式が正しくありません",
  unknown_key: "編集できない項目です",
  newline_not_allowed: "改行は入れられません（1行で書いてください）",
  control_character: "使えない文字が含まれています",
};

function PromptField({
  def,
  value,
  savedValue,
  onChange,
  onRestored,
}: {
  def: AiPromptDef;
  value: string;
  /** 現在保存されている値。差分の表示に使う */
  savedValue: string;
  onChange: (key: AiPromptKey, next: string) => void;
  onRestored: (key: AiPromptKey) => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const validation = validateAiPromptBody(def.key, value);
  const isDefault = value === def.defaultBody;
  const isDirty = value !== savedValue;
  const overLimit = value.trim().length > def.maxLength;

  const counter = `${value.trim().length.toLocaleString()} / ${def.maxLength.toLocaleString()} 文字`;

  return (
    <AdminPanel>
      <div className="space-y-3">
        <AdminField
          label={def.label}
          hint={def.description}
          error={!validation.ok ? REJECT_MESSAGES[validation.reason] ?? "保存できません" : undefined}
        >
          {def.multiline ? (
            <AdminTextarea
              id={def.key}
              value={value}
              onChange={(event) => onChange(def.key, event.target.value)}
              rows={def.key === "consult.operator_note" ? 4 : 12}
              className="font-mono"
            />
          ) : (
            <AdminInput
              id={def.key}
              type="text"
              value={value}
              onChange={(event) => onChange(def.key, event.target.value)}
            />
          )}
        </AdminField>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-xs",
                overLimit ? "font-semibold text-status-critical-fg" : "text-nicchyo-ink/70"
              )}
            >
              {counter}
            </span>
            {isDirty ? <Badge variant="warning">未保存</Badge> : null}
            {isDefault ? <Badge variant="neutral">既定のまま</Badge> : null}
          </div>
          <AdminActions>
            <AdminButton
              size="sm"
              variant="ghost"
              aria-expanded={showHistory}
              onClick={() => setShowHistory((current) => !current)}
            >
              {showHistory ? "履歴を閉じる" : "履歴"}
            </AdminButton>
            <AdminButton
              size="sm"
              onClick={() => onChange(def.key, def.defaultBody)}
              disabled={isDefault}
            >
              既定値に戻す
            </AdminButton>
          </AdminActions>
        </div>

        {showHistory ? (
          <PromptHistory
            def={def}
            onRestored={() => onRestored(def.key)}
            onClose={() => setShowHistory(false)}
          />
        ) : null}
      </div>
    </AdminPanel>
  );
}

export default function AdminAiPromptsPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();

  const [saved, setSaved] = useState<AiPromptSet>(DEFAULT_AI_PROMPTS);
  const [draft, setDraft] = useState<AiPromptSet>(DEFAULT_AI_PROMPTS);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isAdmin) router.push("/");
  }, [isLoading, permissions.isAdmin, router]);

  const loadPrompts = useCallback(async (): Promise<AiPromptSet | null> => {
    try {
      const res = await fetch("/api/admin/ai-prompts");
      if (!res.ok) throw new Error("failed");
      const data = (await res.json()) as { prompts: AiPromptSet };
      return data.prompts;
    } catch {
      showToast.error("プロンプトの取得に失敗しました");
      return null;
    }
  }, []);

  /** 保存直後・初回。編集内容は保存済みの値に揃える */
  const fetchPrompts = useCallback(async () => {
    setLoading(true);
    const prompts = await loadPrompts();
    if (prompts) {
      setSaved(prompts);
      setDraft(prompts);
    }
    setLoading(false);
  }, [loadPrompts]);

  /**
   * 履歴から1項目を戻したあと。
   * 戻した項目だけを新しい値に差し替え、他の項目の未保存の編集は残す
   * （全部を上書きすると、書きかけの文章が黙って消える）
   */
  const handleRestored = useCallback(
    async (key: AiPromptKey) => {
      const prompts = await loadPrompts();
      if (!prompts) return;
      setSaved(prompts);
      setDraft((current) => ({ ...current, [key]: prompts[key] }));
    },
    [loadPrompts]
  );

  useEffect(() => {
    if (!permissions.isAdmin) return;
    void fetchPrompts();
  }, [permissions.isAdmin, fetchPrompts]);

  const handleChange = useCallback((key: AiPromptKey, next: string) => {
    setDraft((current) => ({ ...current, [key]: next }));
  }, []);

  const changedKeys = useMemo(
    () => AI_PROMPT_DEFS.filter((def) => draft[def.key] !== saved[def.key]).map((def) => def.key),
    [draft, saved]
  );

  const invalidKeys = useMemo(
    () => AI_PROMPT_DEFS.filter((def) => !validateAiPromptBody(def.key, draft[def.key]).ok),
    [draft]
  );

  const handleSave = useCallback(async () => {
    if (changedKeys.length === 0 || invalidKeys.length > 0) return;
    setSaving(true);
    try {
      const payload = Object.fromEntries(changedKeys.map((key) => [key, draft[key]]));
      const res = await fetch("/api/admin/ai-prompts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompts: payload, note: note.trim() || undefined }),
      });
      if (!res.ok) throw new Error("failed");
      showToast.success("保存しました");
      setNote("");
      await fetchPrompts();
    } catch {
      showToast.error("保存に失敗しました");
    } finally {
      setSaving(false);
    }
  }, [changedKeys, invalidKeys, draft, note, fetchPrompts]);

  if (isLoading || !permissions.isAdmin) return null;

  return (
    <AdminPage title="AIの設定" width="form">
      <AdminNotice>
        ここで直せるのは話し方と答え方の方針だけです。JSONの出し方などアプリが動くための
        決まりごとはコード側にあり、この画面からは触れないようになっています。
        保存すると次の相談から反映されます。
      </AdminNotice>

      {loading ? (
        <AdminLoadingState />
      ) : (
        <>
          {GROUP_ORDER.map((group) => {
            const defs = AI_PROMPT_DEFS.filter((def) => def.group === group);
            if (defs.length === 0) return null;
            return (
              <AdminSection
                key={group}
                title={GROUP_LABELS[group].title}
                description={GROUP_LABELS[group].description}
              >
                {defs.map((def) => (
                  <PromptField
                    key={def.key}
                    def={def}
                    value={draft[def.key]}
                    savedValue={saved[def.key]}
                    onChange={handleChange}
                    onRestored={handleRestored}
                  />
                ))}
              </AdminSection>
            );
          })}

          <AdminPanel
            footer={
              <>
                <AdminButton onClick={() => setShowPreview((value) => !value)} aria-expanded={showPreview}>
                  {showPreview ? "プレビューを閉じる" : "保存せずにプレビュー"}
                </AdminButton>
                {changedKeys.length > 0 ? (
                  <AdminButton variant="ghost" onClick={() => setDraft(saved)}>
                    編集を取り消す
                  </AdminButton>
                ) : null}
                <AdminButton
                  variant="primary"
                  onClick={handleSave}
                  loading={saving}
                  loadingText="保存中..."
                  disabled={changedKeys.length === 0 || invalidKeys.length > 0}
                >
                  {changedKeys.length > 0 ? `${changedKeys.length}件を保存` : "変更なし"}
                </AdminButton>
              </>
            }
          >
            <div className="space-y-3">
              <AdminField
                label="変更した理由（任意）"
                hint="あとで履歴を見たときに、なぜ直したのかが分かるようにしておくと戻しやすくなります。"
              >
                <AdminInput
                  id="ai-prompt-note"
                  type="text"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={200}
                  placeholder="例: 土佐弁が濃すぎたので弱めた"
                />
              </AdminField>
              {invalidKeys.length > 0 ? (
                <AdminNotice tone="critical">入力に問題がある項目があります</AdminNotice>
              ) : null}
            </div>
          </AdminPanel>

          {showPreview ? <PromptPreview prompts={draft} /> : null}

          {/*
            モデル選択は文面の編集とは別の保存ボタンを持つ。
            文面の「保存」に巻き込むと、書きかけの文章を保存する気がないときにも
            モデルの変更が本番へ出てしまう
          */}
          <ModelSettings />

          {/* モデルを切り替える前に、その場で返事と所要時間を比べる */}
          <ModelPlayground />

          {/*
            会話設定も文面とは別の保存ボタンを持つ。理由はモデル選択と同じ。
            発話数・返答の長さは効きが大きいので、書きかけの文面と一緒に
            本番へ出してしまわないようにする
          */}
          <ConversationSettings />
        </>
      )}
    </AdminPage>
  );
}
