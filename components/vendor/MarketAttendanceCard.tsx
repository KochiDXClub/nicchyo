"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Surface } from "@/components/ui";
import type { AttendanceOccurrence } from "@/lib/market/attendance";
import VendorSheet from "./VendorSheet";

type Option = AttendanceOccurrence & {
  response: boolean | null;
  canAttend: boolean;
  marketClosed: boolean;
};
type Choice = { option: Option; willAttend: boolean };

const dateFormat = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", timeZone: "UTC" });
const compactDateFormat = new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric", timeZone: "UTC" });

function optionKey(option: Option) {
  return `${option.marketId}:${option.date}`;
}

function occurrenceLabel(option: Option) {
  return `${dateFormat.format(new Date(option.date + "T00:00:00Z"))}、${option.marketName}`;
}

export default function MarketAttendanceCard() {
  const titleId = useId();
  const [options, setOptions] = useState<Option[]>([]);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const focusNext = useRef<string | null>(null);
  const focusButtons = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/vendor/attendance", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const { options } = await res.json() as { options: Option[] };
        if (!controller.signal.aborted) setOptions(options);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [request]);

  useEffect(() => {
    const key = focusNext.current;
    if (key === null) return;
    focusNext.current = null;
    focusButtons.current.get(key)?.focus();
  }, [options, editing]);

  function trackFocus(key: string, button: HTMLButtonElement | null) {
    if (button) focusButtons.current.set(key, button);
    else focusButtons.current.delete(key);
  }

  function closeChoice() {
    if (inFlight.current) return;
    setChoice(null);
    setError("");
  }

  async function save() {
    if (!choice || inFlight.current) return;
    const { option, willAttend } = choice;
    if (option.marketClosed || (willAttend && !option.canAttend)) return;

    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/vendor/attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketId: option.marketId, date: option.date, willAttend }),
      });
      if (!response.ok) {
        setError(response.status === 409
          ? "この開催回は登録できません。休み登録と開催状況を確認してください。"
          : "保存できませんでした。もう一度お試しください。");
        return;
      }
      const key = optionKey(option);
      focusNext.current = key;
      setOptions((prev) => prev.map((item) => optionKey(item) === key
        ? { ...item, response: willAttend } : item));
      setEditing(null);
      setChoice(null);
    } catch {
      setError("保存できませんでした。もう一度お試しください。");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  if (failed) {
    return (
      <Surface className="mb-6 flex flex-wrap items-center gap-2">
        <p>出店確認を読み込めませんでした。</p>
        <Button variant="quiet" size="sm" onClick={() => { setFailed(false); setRequest((n) => n + 1); }}>再読み込み</Button>
      </Surface>
    );
  }
  if (options.length === 0) return null;

  function beginChoice(option: Option, willAttend: boolean, opener: HTMLButtonElement) {
    opener.focus();
    setChoice({ option, willAttend });
  }

  const choiceLabel = choice?.willAttend ? "出店する" : "出店しない";

  return (
    <Surface className="mb-6">
      {options.map((option) => {
        const key = optionKey(option);
        const label = occurrenceLabel(option);
        const isEditing = editing === key;
        const registered = option.response !== null && !isEditing && !option.marketClosed;
        return (
          <section key={key} aria-label={label} className="border-t border-line py-5 first:border-t-0 first:pt-0 last:pb-0">
            {registered ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p role="status" className="font-semibold">
                  {option.response && !option.canAttend ? "休み登録が優先されています"
                    : option.response ? "出店するで登録しました" : "出店しないで登録しました"}
                </p>
                <Button ref={(button) => trackFocus(key, button)} variant="quiet" size="sm"
                  onClick={() => { focusNext.current = key; setEditing(key); }}>
                  出店状況を編集
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <h2 className="text-base font-medium">
                  {compactDateFormat.format(new Date(option.date + "T00:00:00Z"))} {option.marketName}に出店しますか？
                </h2>
                {option.marketClosed ? (
                  <p className="text-sm text-nicchyo-muted">開催中止のため登録できません。</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="primary"
                        ref={option.canAttend ? (button) => trackFocus(key, button) : undefined}
                        disabled={!option.canAttend}
                        onClick={(event) => beginChoice(option, true, event.currentTarget)}>
                        出店する
                      </Button>
                      <Button variant="quiet" size="sm"
                        ref={!option.canAttend ? (button) => trackFocus(key, button) : undefined}
                        onClick={(event) => beginChoice(option, false, event.currentTarget)}>
                        出店しない
                      </Button>
                    </div>
                    {!option.canAttend && <p className="text-sm text-nicchyo-muted">休み登録があるため「出店する」は選べません。</p>}
                    {isEditing && (
                      <Button variant="ghost" size="sm" onClick={() => { focusNext.current = key; setEditing(null); }}>
                        編集をやめる
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
      {/* 本文の stacking context の外に置き、下部ナビより前に出す。 */}
      {choice && createPortal(
        <VendorSheet labelledBy={titleId} onClose={closeChoice} busy={saving}>
          <div className="space-y-3 p-5">
            <h2 id={titleId} className="font-display text-lg font-bold">「{choiceLabel}」で登録しますか？</h2>
            <p className="text-sm text-nicchyo-muted">{occurrenceLabel(choice.option)}</p>
            {error && <p role="alert" className="text-sm text-nicchyo-ink">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button variant="quiet" data-autofocus disabled={saving} onClick={closeChoice}>戻る</Button>
              <Button loading={saving} loadingText="登録中…" onClick={() => void save()}>登録する</Button>
            </div>
          </div>
        </VendorSheet>,
        document.body,
      )}
    </Surface>
  );
}
