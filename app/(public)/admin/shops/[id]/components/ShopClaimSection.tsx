"use client";

import { useState } from "react";
import { AdminButton, AdminPanel } from "@/components/admin";
import { showToast } from "@/lib/admin/toast";
import { issueClaims, type IssueResult, type ShopClaimRow } from "@/lib/admin/shopClaimsClient";
import { ClaimStateBadge } from "../../components/ClaimStateBadge";
import { UnlinkShopModal } from "../../components/UnlinkShopModal";
import ShopActivityModal from "../../components/ShopActivityModal";
import QrSheet from "../../components/QrSheet";
import { IssuedQrPanel } from "../../components/IssuedQrPanel";

/**
 * 店舗の代表者を決める QR コード。出店者に配るQRの発行（再発行）、紐づけの解除、操作ログ。
 * 発行したQRの中身は、発行した応答でしか見られない（閉じる・読み込み直すと二度と表示できない）。
 * 状態は親（ShopAccountSection）が持ち、変えたら onChanged で読み直させる。
 */
export function ShopClaimSection({ claim, onChanged }: { claim: ShopClaimRow; onChanged: () => void | Promise<void> }) {
  const [issuing, setIssuing] = useState(false);
  const [results, setResults] = useState<IssueResult[] | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<ShopClaimRow | null>(null);
  const [logTarget, setLogTarget] = useState<ShopClaimRow | null>(null);

  const handleIssue = async () => {
    setIssuing(true);
    try {
      const issued = await issueClaims([claim.vendorId]);
      setResults(issued);
      if (issued.some((r) => r.status === "ok")) showToast.success("QRコードを発行しました");
      else showToast.error("QRコードを発行できませんでした（すでに代表者がいる場合は、先に紐づけを解除してください）");
      await onChanged();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "QRコードを発行できませんでした");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <AdminPanel
      as="section"
      title="代表者（QRコード）"
      description="出店者に配るQRコードで、Googleアカウントを店舗の代表者として紐づけます。再発行すると前のQRは使えなくなります。"
      footer={
        <>
          <AdminButton size="sm" onClick={() => setLogTarget(claim)}>操作ログ</AdminButton>
          {claim.state === "claimed" ? (
            <AdminButton variant="dangerSecondary" size="sm" onClick={() => setUnlinkTarget(claim)}>
              紐づけを解除
            </AdminButton>
          ) : (
            <AdminButton variant="primary" size="sm" loading={issuing} loadingText="発行しています…" onClick={handleIssue}>
              {claim.state === "qr_issued" ? "QRを再発行" : "QRを発行"}
            </AdminButton>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <ClaimStateBadge state={claim.state} />
          <span className="text-sm text-nicchyo-ink/70">メンバー {claim.memberCount}人</span>
        </div>

        {results && results.some((r) => r.status === "ok") && (
          <IssuedQrPanel onClose={() => setResults(null)}>
            <QrSheet results={results} />
          </IssuedQrPanel>
        )}
      </div>

      <UnlinkShopModal shop={unlinkTarget} onClose={() => setUnlinkTarget(null)} onUnlinked={onChanged} />
      <ShopActivityModal shop={logTarget} onClose={() => setLogTarget(null)} />
    </AdminPanel>
  );
}
