"use client";

/**
 * 保存前プレビュー
 *
 * 編集中の値でシステムプロンプトを組み立てて、そのまま見せる。
 * buildGrandmaAiSystemPrompt は純粋な関数なので、サーバーに送らずに
 * ブラウザ側で組み立てられる（保存していない値をDBに書かずに試せる）。
 */

import { useMemo } from "react";
import { AdminPanel } from "@/components/admin";
import { CONSULT_CHARACTERS } from "@/app/(public)/consult/data/consultCharacters";
import { buildGrandmaAiSystemPrompt } from "@/lib/grandma/prompts/consultSystemPrompt";
import { buildStreamingFormatPrompt } from "@/lib/grandma/prompts/consultConversation";
import type { AiPromptSet } from "@/lib/grandma/prompts/promptKeys";

export function PromptPreview({ prompts }: { prompts: AiPromptSet }) {
  /** プレビュー用の話し手。実際はユーザーが選んだキャラ（未選択ならランダム）になる */
  const previewCharacters = useMemo(() => CONSULT_CHARACTERS.slice(0, 1), []);

  const preview = useMemo(() => {
    return buildGrandmaAiSystemPrompt(
      previewCharacters,
      buildStreamingFormatPrompt(previewCharacters),
      prompts
    );
  }, [previewCharacters, prompts]);

  return (
    <AdminPanel
      as="section"
      title="保存前プレビュー"
      description="いま入力している内容で、AIに送られる文の全体です。保存はまだされていません。話し手はプレビュー用の例で、実際はユーザーが選んだキャラクターになります。"
    >
      {/* スマホでは箱の中でスクロールさせず、ページごと読む */}
      <pre className="whitespace-pre-wrap break-words rounded-btn bg-nicchyo-ink/[0.03] p-3 font-mono text-xs leading-relaxed text-nicchyo-ink sm:max-h-96 sm:overflow-y-auto">
        {preview}
      </pre>
      <p className="mt-2 text-xs text-nicchyo-ink/70">{preview.length.toLocaleString()} 文字</p>
    </AdminPanel>
  );
}
