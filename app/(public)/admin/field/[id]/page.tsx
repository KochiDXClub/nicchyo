"use client";

export const dynamic = "force-dynamic";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { AdminPage, ErrorBoundary } from "@/components/admin";
import { FieldShopEditor } from "../components/FieldShopEditor";

function FieldEditContent() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isAdmin) router.push("/");
  }, [isLoading, permissions.isAdmin, router]);

  if (isLoading || !permissions.isAdmin || !id) return null;

  return (
    // 保存の操作は画面の下に固定する（FieldShopEditor が下の余白を自分で持つ）
    <AdminPage title="店舗の登録" description="聞いた内容をその場で入力して保存します" width="form" withBottomPadding={false}>
      <FieldShopEditor shopId={id} />
    </AdminPage>
  );
}

export default function AdminFieldEditPage() {
  return (
    <ErrorBoundary>
      <FieldEditContent />
    </ErrorBoundary>
  );
}
