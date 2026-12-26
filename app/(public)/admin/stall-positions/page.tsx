import { AdminPage } from "@/components/admin";
import { StallPositionClient } from "./components/StallPositionClient";

export const dynamic = "force-dynamic";

/** 区画の実際の位置を記録するページ。認可は app/(public)/admin/layout.tsx が行う（管理者以外はトップへ） */
export default function AdminStallPositionsPage() {
  return (
    <AdminPage title="区画の実際の位置" width="wide">
      <StallPositionClient />
    </AdminPage>
  );
}
