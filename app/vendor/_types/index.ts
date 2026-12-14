export type ExpirationPreset = "1h" | "sunday" | "custom";

export type PostStatus = "active" | "expired" | "scheduled";

export type Post = {
  id: string;
  vendor_id: string;
  text: string;
  image_url?: string;
  created_at: string;
  expiration_time: string;
  market_id?: string | null;
  market_date?: string | null;
  market_name?: string | null;
  status: PostStatus;
  /** ハートリアクション数（content_reactions 集計。取得失敗時は undefined） */
  heartCount?: number;
  /** 見た人の数（content_views 集計。1人1回。取得失敗時は undefined） */
  viewCount?: number;
};

/** 出店者アナリティクス用のハート集計 */
export type HeartSummary = {
  total: number;
  thisWeek: number;
};

export type PaymentMethod = "cash" | "card" | "paypay" | "ic";

export type RainPolicy = "outdoor" | "tent" | "cancel" | "undecided";

export type Store = {
  id: string;
  vendor_id: string;
  name: string;
  owner_name?: string;
  /** 店主名を公開ページに表示するか。既定は非公開。 */
  owner_name_public?: boolean;
  category_id: string;
  style: string;
  style_tags: string[];
  main_products: string[];
  main_product_prices: Record<string, number | null>;
  payment_methods: PaymentMethod[];
  rain_policy: RainPolicy;
  schedule: string[];
  shop_image_url?: string;
  sns_instagram?: string;
  sns_x?: string;
  sns_hp?: string;
  business_hours_start?: string;
  business_hours_end?: string;
  /** バナーのテーマカラー（プリセットキー） */
  theme_color?: "amber" | "green" | "orange" | "earth" | "navy" | "rose";
  /** キャッチコピー（20文字以内） */
  catchphrase?: string;
};

/** お店が見られた数（過去7日・その前の7日）と、過去7日の時間帯・流入元 */
export type ShopViewSummary = {
  thisWeek: number;
  lastWeek: number;
  hourly: { hour: number; views: number }[];
  sources: { map: number; search: number; direct: number };
  /** 時間帯・流入元が、回数のうち一部（直近の行）だけから数えたものか */
  sampled: boolean;
};

export type SearchKeywordTrend = {
  keyword: string;
  count: number;
  matchesMyProducts: boolean;
};

export type AiConsultTopic = {
  category: string;
  count: number;
};

export type AiKeyword = {
  keyword: string;
  count: number;
};

export type AiConsultAnalytics = {
  topics: AiConsultTopic[];
  keywords: AiKeyword[];
  recommendationCount: number;
  totalCount: number;
};
