// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("送信設定がない場合は単発・一括ともログを出さずスキップを返す", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  const { sendEmail, sendBulkEmails } = await import("./mailer");
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {})
  );
  const content = { subject: "テスト件名", html: "<p>テスト本文</p>" };
  const recipients = ["first@example.invalid", "second@example.invalid"];

  expect(await sendEmail({ ...content, to: recipients[0] })).toEqual({ ok: true, skipped: true });
  expect(await sendBulkEmails({ ...content, recipients })).toEqual({
    sentCount: 0, failedRecipients: [], skipped: true,
  });
  for (const log of logs) expect(log).not.toHaveBeenCalled();
});
