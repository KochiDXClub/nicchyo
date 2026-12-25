import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CODE_AI_CATALOG, DEFAULT_AI_MODEL_SETTINGS, resolveAiModelChoice } from "./models";
import {
  EMBEDDING_MODEL,
  readOpenAiError,
  requestChatCompletion,
  requestEmbeddings,
} from "./openaiFetch";

const model = resolveAiModelChoice(CODE_AI_CATALOG, DEFAULT_AI_MODEL_SETTINGS.consult, "consult");

/** 直近の fetch 呼び出しから URL・ヘッダ・パース済みボディを取り出す */
function lastCall() {
  const mock = vi.mocked(globalThis.fetch);
  const [url, init] = mock.mock.calls.at(-1) as [string, RequestInit];
  return {
    url,
    init,
    headers: init.headers as Record<string, string>,
    body: JSON.parse(init.body as string),
  };
}

describe("openaiFetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("requestChatCompletion", () => {
    const messages = [{ role: "system", content: "テスト" }];

    it("Chat Completions のエンドポイントへ POST する", async () => {
      await requestChatCompletion("sk-test", model, { messages });
      const call = lastCall();
      expect(call.url).toBe("https://api.openai.com/v1/chat/completions");
      expect(call.init.method).toBe("POST");
    });

    it("APIキーを Authorization ヘッダに載せる", async () => {
      await requestChatCompletion("sk-test", model, { messages });
      const call = lastCall();
      expect(call.headers.Authorization).toBe("Bearer sk-test");
      expect(call.headers["Content-Type"]).toBe("application/json");
    });

    // ボディの組み立ては models.ts に任せている。呼び出し側が model や
    // max_tokens を直接書かなくてよくなっていることを、ここでも押さえておく
    it("モデルごとの差の吸収を buildChatCompletionBody に通す", async () => {
      await requestChatCompletion("sk-test", model, {
        messages,
        maxOutputTokens: 500,
        temperature: 0.7,
      });
      expect(lastCall().body).toEqual({
        model: "gpt-6-luna",
        messages,
        max_completion_tokens: 500,
        reasoning_effort: "none",
      });
    });

    it("signal を渡すと fetch にそのまま載せる（未指定なら undefined）", async () => {
      await requestChatCompletion("sk-test", model, { messages });
      expect(lastCall().init.signal).toBeUndefined();

      const controller = new AbortController();
      await requestChatCompletion("sk-test", model, { messages }, controller.signal);
      expect(lastCall().init.signal).toBe(controller.signal);
    });

    it("打ち切られた呼び出しは例外で落ちる（呼び出し側の catch に任せる）", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: RequestInit) => {
          if (init.signal?.aborted) throw init.signal.reason;
          return new Response("{}", { status: 200 });
        })
      );
      const controller = new AbortController();
      controller.abort(new DOMException("timeout", "TimeoutError"));
      await expect(
        requestChatCompletion("sk-test", model, { messages }, controller.signal)
      ).rejects.toThrow("timeout");
    });

    it("ストリーミング指定をそのまま渡す", async () => {
      const sse = 'data: {"choices":[{"delta":{"content":"あるで"}}]}\n\ndata: [DONE]\n\n';
      vi.mocked(fetch).mockResolvedValueOnce(new Response(sse));
      const response = await requestChatCompletion("sk-test", model, { messages, stream: true });
      expect(lastCall().body).toMatchObject({
        model: "gpt-6-luna",
        reasoning_effort: "none",
        stream: true,
      });
      expect(await response.text()).toBe(sse);
    });

    it("店舗翻訳の JSON モードを Luna の既定リクエストに保つ", async () => {
      const translation = { items: [{ key: "1", name: "Sunday Market" }] };
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({
        choices: [{ message: { content: JSON.stringify(translation) } }],
      }));
      const translationModel = resolveAiModelChoice(
        CODE_AI_CATALOG, DEFAULT_AI_MODEL_SETTINGS.translation, "translation"
      );
      const response = await requestChatCompletion("sk-test", translationModel, {
        messages,
        responseFormat: { type: "json_object" },
        maxOutputTokens: 500,
        temperature: 0.2,
      });
      expect(lastCall().body).toEqual({
        model: "gpt-6-luna",
        messages,
        response_format: { type: "json_object" },
        max_completion_tokens: 500,
        reasoning_effort: "none",
      });
      const result = await response.json();
      expect(JSON.parse(result.choices[0].message.content)).toEqual(translation);
    });

    it("上流の失敗レスポンスは解釈せずそのまま返す（失敗時の返し方は呼び出し側の責任）", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })));
      vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await requestChatCompletion("sk-test", model, { messages });
      expect(res.ok).toBe(false);
      expect(res.status).toBe(500);
      // ボディは clone から読むので、呼び出し側がまだ読める
      expect(await res.text()).toBe("boom");
    });

    describe("model_not_found のフォールバック", () => {
      const notFound = () =>
        new Response(
          JSON.stringify({
            error: { code: "model_not_found", message: "Project does not have access" },
          }),
          { status: 400 }
        );
      const nano = resolveAiModelChoice(
        CODE_AI_CATALOG,
        { modelId: "gpt-5.4-nano", reasoningEffort: "low" },
        "consult"
      );

      beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
      });

      it("選んだモデルが使えなければ既定モデルでやり直す", async () => {
        const fetchMock = vi
          .fn()
          .mockResolvedValueOnce(notFound())
          .mockResolvedValueOnce(new Response("{}", { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        const res = await requestChatCompletion("sk-test", nano, { messages, maxOutputTokens: 100 });
        expect(res.ok).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        // 2回目は既定モデルの流儀（max_completion_tokens、reasoning_effort: none）で送る
        expect(lastCall().body).toEqual({ model: "gpt-6-luna", messages, max_completion_tokens: 100, reasoning_effort: "none" });
      });

      it("既定モデルそのものが使えないときはやり直さない", async () => {
        const fetchMock = vi.fn().mockResolvedValue(notFound());
        vi.stubGlobal("fetch", fetchMock);
        const res = await requestChatCompletion("sk-test", model, { messages });
        expect(res.status).toBe(400);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it("model_not_found 以外の失敗ではやり直さない", async () => {
        const fetchMock = vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ error: { code: "rate_limit_exceeded" } }), { status: 429 })
        );
        vi.stubGlobal("fetch", fetchMock);
        const res = await requestChatCompletion("sk-test", nano, { messages });
        expect(res.status).toBe(429);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it("fallbackDef を外して渡せば、使えないモデルの失敗がそのまま返る（管理画面のテスト用）", async () => {
        const fetchMock = vi.fn().mockResolvedValue(notFound());
        vi.stubGlobal("fetch", fetchMock);
        const { fallbackDef: _omit, ...noFallback } = nano;
        void _omit;
        const res = await requestChatCompletion("sk-test", noFallback, { messages });
        expect(res.status).toBe(400);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("readOpenAiError", () => {
    it("OpenAI のエラー本文から code と message を取り出す", async () => {
      const res = new Response(
        JSON.stringify({ error: { code: "model_not_found", message: "no access" } }),
        { status: 400 }
      );
      const detail = await readOpenAiError(res);
      expect(detail).toEqual({
        status: 400,
        code: "model_not_found",
        message: "no access",
        summary: "HTTP 400 model_not_found: no access",
      });
    });

    it("JSON でない本文はそのまま message にする", async () => {
      const detail = await readOpenAiError(new Response("Bad Gateway", { status: 502 }));
      expect(detail.code).toBeNull();
      expect(detail.summary).toBe("HTTP 502: Bad Gateway");
    });
  });

  describe("requestEmbeddings", () => {
    it("Embeddings のエンドポイントへ POST する", async () => {
      await requestEmbeddings("sk-test", "文旦");
      const call = lastCall();
      expect(call.url).toBe("https://api.openai.com/v1/embeddings");
      expect(call.init.method).toBe("POST");
      expect(call.headers.Authorization).toBe("Bearer sk-test");
    });

    it("埋め込みモデル名を1箇所に集約する", async () => {
      await requestEmbeddings("sk-test", "文旦");
      expect(lastCall().body.model).toBe(EMBEDDING_MODEL);
    });

    it("1件でも複数件でも、渡した形のまま input に載せる", async () => {
      await requestEmbeddings("sk-test", "文旦");
      expect(lastCall().body.input).toBe("文旦");

      await requestEmbeddings("sk-test", ["文旦", "小夏"]);
      expect(lastCall().body.input).toEqual(["文旦", "小夏"]);
    });

    it("signal を渡すと fetch にそのまま載せる（未指定なら undefined）", async () => {
      await requestEmbeddings("sk-test", "文旦");
      expect(lastCall().init.signal).toBeUndefined();
      const controller = new AbortController();
      await requestEmbeddings("sk-test", "文旦", controller.signal);
      expect(lastCall().init.signal).toBe(controller.signal);
    });
  });
});

describe("requestChatCompletion（Anthropic のモデル）", () => {
  const haiku = resolveAiModelChoice(CODE_AI_CATALOG, { modelId: "claude-haiku-5-5" }, "consult");
  const messages = [{ role: "user", content: "こんにちは" }];

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("ANTHROPIC_API_KEY が無ければ OpenAI は呼ばず、既定のモデルに切り替わる", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    await requestChatCompletion("sk-test", haiku, { messages });
    const calls = vi.mocked(globalThis.fetch).mock.calls;
    expect(calls).toHaveLength(1);
    const [url, init] = calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(JSON.parse(init.body as string).model).toBe("gpt-6-luna");
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
