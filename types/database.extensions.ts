import type { Database, Json } from "./database.types";
import type {
  VendorInquiryCategory,
  VendorInquiryReplySenderRole,
  VendorInquiryTopic,
  VendorInquiryUrgency,
} from "@/lib/vendorInquiries/constants";
import type { SnapshotFile, SnapshotSummary } from "@/lib/code-health/types";
// market_weather_hourly / market_weather_targets（supabase/migrations/20261223090000_market_weather_hourly.sql）
import type { MarketWeatherRow, MarketWeatherTarget } from "@/lib/market/weather";

// ── Tables not included in Supabase auto-generated types ──────────────────────
// These must be maintained manually until the next `supabase gen types` run.

export type AdminNotificationRow = {
  id: string;
  created_at: string;
  is_read: boolean;
  type: string | null;
  title: string | null;
  body: string | null;
  link: string | null;
};

// vendor_inquiries / vendor_inquiry_replies
// supabase/migrations/20260830100000_create_vendor_inquiries.sql 参照。
// `supabase gen types` を再実行した時点で、生成される型に置き換える。
// union型の定義はバリデーション側（lib/vendorInquiries/constants.ts）を単一の情報源とし、
// 片方だけ直して気づかない事故を防ぐためここでは再エクスポートのみ行う。
export type {
  VendorInquiryTopic,
  VendorInquiryCategory,
  VendorInquiryUrgency,
  VendorInquiryReplySenderRole,
} from "@/lib/vendorInquiries/constants";

export type VendorInquiryRow = {
  id: string;
  vendor_id: string | null;
  topic: VendorInquiryTopic;
  category: VendorInquiryCategory;
  urgency: VendorInquiryUrgency;
  body: string;
  image_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type AiPromptRow = {
  id: string;
  key: string;
  body: string;
  version: number;
  is_active: boolean;
  note: string | null;
  updated_by: string | null;
  created_at: string;
};

export type AiModelRow = {
  id: string;
  provider: "openai" | "anthropic";
  label: string;
  description: string;
  token_param: "max_tokens" | "max_completion_tokens";
  supports_temperature: boolean;
  reasoning_efforts: string[];
  reasoning_headroom_tokens: number;
  price_input_per_mtok: number;
  price_output_per_mtok: number;
  is_selectable: boolean;
  sort_order: number;
  /** 手で能力の列を変えたときの記録。通常はマイグレーションが入れるので null */
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type VendorInquiryInsert = Pick<VendorInquiryRow, "topic" | "category" | "body"> &
  Partial<Pick<VendorInquiryRow, "id" | "vendor_id" | "urgency" | "image_url" | "status" | "created_at" | "updated_at">>;

export type VendorInquiryUpdate = Partial<Omit<VendorInquiryRow, "id" | "created_at">>;

export type VendorInquiryReplyRow = {
  id: string;
  inquiry_id: string;
  sender_role: VendorInquiryReplySenderRole;
  sender_id: string | null;
  body: string;
  created_at: string;
};

export type VendorInquiryReplyInsert = Pick<VendorInquiryReplyRow, "inquiry_id" | "sender_role" | "body"> &
  Partial<Pick<VendorInquiryReplyRow, "id" | "sender_id" | "created_at">>;

export type AiUseCaseRow = {
  key: string;
  label: string;
  description: string;
  model_id: string | null;
  reasoning_effort: string | null;
  is_enabled: boolean;
  sort_order: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

// code_health_snapshots
// supabase/migrations/20260927120000_create_code_health_snapshots.sql 参照。
// summary/files の中身は lib/code-health/types.ts を単一の情報源とする。
export type CodeHealthSnapshotRow = {
  id: string;
  commit: string;
  branch: string;
  summary: SnapshotSummary;
  files: SnapshotFile[];
  created_at: string;
};

export type MapViewSettingsRow = {
  key: string;
  mode: "auto" | "manual";
  padding_meters: number;
  north: number | null;
  south: number | null;
  east: number | null;
  west: number | null;
  min_zoom: number;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type AiConversationSettingRow = {
  key: string;
  value: number;
  min_value: number;
  max_value: number;
  updated_by: string | null;
  updated_at: string;
};

// shop_translations
// supabase/migrations/20261020100000_create_shop_translations.sql 参照。
export type ShopTranslationRow = {
  vendor_id: string;
  locale: string;
  name: string | null;
  strength: string | null;
  style: string | null;
  rain_policy: string | null;
  products: Record<string, string>;
  source_hash: string;
  status: "auto" | "reviewed";
  model: string | null;
  updated_at: string;
};

export type EmbeddingSyncRunRow = {
  id: string;
  target: "vendors" | "knowledge";
  source: "manual" | "scheduled" | "script";
  actor_id: string | null;
  status: "running" | "succeeded" | "failed" | "interrupted";
  processed_count: number | null;
  started_at: string;
  finished_at: string | null;
  version_number: number | null;
};

export type EmbeddingSyncHistory = {
  runs: Omit<EmbeddingSyncRunRow, "actor_id">[];
  vendors: number;
  knowledge: number;
};

type ExtendedPublicSchema = Omit<Database["public"], "Tables" | "Functions"> & {
  Functions: Database["public"]["Functions"] & {
    begin_shop_translation: {
      Args: { p_source: "scheduled" | "manual" };
      Returns: string | null;
    };
    finish_shop_translation: {
      Args: { p_run_id: string; p_status: "succeeded" | "partial" | "failed" | "interrupted"; p_translated: number; p_failed: number };
      Returns: undefined;
    };
    begin_embedding_sync: {
      Args: { p_target: EmbeddingSyncRunRow["target"]; p_source: EmbeddingSyncRunRow["source"]; p_actor_id: string | null };
      Returns: Pick<EmbeddingSyncRunRow, "id" | "started_at">[];
    };
    stage_embedding_batch: {
      Args: { p_run_id: string; p_rows: Json };
      Returns: undefined;
    };
    finish_embedding_sync: {
      Args: { p_run_id: string; p_succeeded: boolean; p_processed_count: number };
      Returns: { finished_at: string; version_number: number | null }[];
    };
    read_embedding_sync_history: {
      Args: Record<PropertyKey, never>;
      Returns: EmbeddingSyncHistory[];
    };
    market_weather_targets: {
      Args: { p_from: string; p_to: string };
      Returns: MarketWeatherTarget[];
    };
    match_knowledge_context: {
      Args: Database["public"]["Functions"]["match_knowledge_embeddings"]["Args"];
      Returns: { id: string; category: string | null; title: string | null; content: string | null; image_url: string | null; similarity: number }[];
    };
  };
  Tables: Database["public"]["Tables"] & {
    admin_notifications: {
      Row: AdminNotificationRow;
      Insert: Omit<AdminNotificationRow, "id" | "created_at" | "is_read"> & { is_read?: boolean };
      Update: Partial<Omit<AdminNotificationRow, "id" | "created_at">>;
      Relationships: never[];
    };
    vendor_inquiries: {
      Row: VendorInquiryRow;
      Insert: VendorInquiryInsert;
      Update: VendorInquiryUpdate;
      Relationships: never[];
    };
    vendor_inquiry_replies: {
      Row: VendorInquiryReplyRow;
      Insert: VendorInquiryReplyInsert;
      Update: Partial<VendorInquiryReplyRow>;
      Relationships: never[];
    };
    ai_conversation_settings: {
      Row: AiConversationSettingRow;
      // 行を足しても新しい設定は生まれない（値を読むのはコード側）。
      // 設定の追加はマイグレーションとコードの対応が要るので insert は塞ぐ
      Insert: never;
      // 上下限はマイグレーションが正本。運営が変えるのは値だけ
      Update: Partial<Pick<AiConversationSettingRow, "value" | "updated_by">>;
      Relationships: never[];
    };
    market_weather_hourly: {
      Row: MarketWeatherRow & { fetched_at: string };
      Insert: MarketWeatherRow & { fetched_at?: string };
      Update: Partial<MarketWeatherRow & { fetched_at: string }>;
      Relationships: never[];
    };
    ai_prompts: {
      Row: AiPromptRow;
      // version はトリガ（ai_prompts_activate_new_version）が採番するので送らない。
      // is_active も型で塞ぐ（false を送るとトリガの切り替えが走らず、
      // そのキーのアクティブ行が消えて既定値に落ちた状態を作れてしまう）
      Insert: Pick<AiPromptRow, "key" | "body"> &
        Partial<Pick<AiPromptRow, "note" | "updated_by">>;
      Update: Partial<Pick<AiPromptRow, "is_active" | "note">>;
      Relationships: never[];
    };
    ai_models: {
      Row: AiModelRow;
      // モデル台帳の追加・変更はマイグレーションで行う。APIから書かせない。
      // 能力の列を間違えると、そのモデルを使う機能の全リクエストが落ちる
      Insert: never;
      Update: never;
      Relationships: never[];
    };
    ai_use_cases: {
      Row: AiUseCaseRow;
      // 機能の追加はマイグレーションで行う。APIから作らせない
      // （行を足してもコード側に呼び出しが無ければ何も起きないため）
      Insert: never;
      // 運営が変えられるのは「どのモデルを当てるか」だけ
      Update: Partial<Pick<AiUseCaseRow, "model_id" | "reasoning_effort" | "updated_by">>;
      Relationships: never[];
    };
    map_view_settings: {
      Row: MapViewSettingsRow;
      // 行を増やすのはマイグレーション。APIが触るのは key = 'default' の中身だけ
      Insert: Pick<MapViewSettingsRow, "key"> &
        Partial<Omit<MapViewSettingsRow, "key" | "created_at" | "updated_at">>;
      Update: Partial<Omit<MapViewSettingsRow, "key" | "created_at" | "updated_at">>;
      Relationships: never[];
    };
    shop_translations: {
      Row: ShopTranslationRow;
      // 書き込みは service_role のサーバー処理（lib/i18n/shopTranslation.server.ts）だけ
      Insert: Omit<ShopTranslationRow, "updated_at"> & { updated_at?: string };
      Update: Partial<ShopTranslationRow>;
      Relationships: never[];
    };
    code_health_snapshots: {
      Row: CodeHealthSnapshotRow;
      // 書き込みは本番ビルド（scripts/code-health/save-on-deploy.mjs）が service role で行う。
      // 管理画面からは読むだけなので API からの insert/update は塞ぐ
      Insert: never;
      Update: never;
      Relationships: never[];
    };
  };
};

export type DatabaseWithExtensions = Omit<Database, "public"> & {
  public: ExtendedPublicSchema;
};

// shop_members / vendor_activity_logs
// supabase/migrations/20261003100000_create_shop_members.sql / 20261003100200_create_vendor_activity_logs.sql 参照。
// `supabase gen types` を再実行した時点で、生成される型に置き換える。
// 権限キー・役割の union は lib/vendor/shopPermissions.ts を単一の情報源とする。
import type { ShopMemberRole, ShopPermission } from "@/lib/vendor/shopPermissions";

export type ShopMemberRow = {
  vendor_id: string;
  user_id: string;
  role: ShopMemberRole;
  permissions: ShopPermission[];
  invited_by: string | null;
  created_at: string;
  updated_at: string;
};

export type VendorActivityLogRow = {
  id: number;
  vendor_id: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  created_at: string;
};
