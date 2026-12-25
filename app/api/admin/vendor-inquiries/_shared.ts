import { authorizeModerator } from "@/lib/auth/requireAdminApi";

/**
 * vendor_inquiries / vendor_inquiry_replies を扱うサービスロールクライアント。
 * 「env未設定なら null（呼び出し側で503にする）」という同じ実装が他にも
 * あったため、共通の createAdminServiceClientOrNull に1本化した
 */
export { createAdminServiceClientOrNull as createAdminClient } from "@/lib/auth/requireAdminApi";

/**
 * moderator 以上のロールを持つログイン済みユーザーだけを通す。
 *
 * 共通の requireAdminApi は admin のみを通すため、moderator も対象にする
 * この機能では使えない（#470 の運営＝admin/moderator）。
 */
export const authorizeRequest = () => authorizeModerator();
