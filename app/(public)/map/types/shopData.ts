/**
 * 店舗データ型定義
 *
 * 【設計方針】
 * 将来的に「出店者自身が店舗情報を編集できる」ことを前提とした構造
 *
 * 【責務の分離】
 * 1. ShopEditableData: 出店者が編集できるデータ
 * 2. ShopSystemData: 運営のみが管理するデータ
 * 3. ShopDisplaySettings: 表示設定（運営承認が必要）
 * 4. Shop: 上記すべてを統合した完全なデータ
 *
 * 【公平性の保証】
 * - 位置情報（position, lat, lng）は運営管理
 * - 表示優先度も運営管理
 * - 出店者が勝手に目立つ設定にできない
 *
 * 【将来の拡張】
 * - 出店者ログイン・編集機能
 * - 承認フロー（編集内容を運営が承認）
 * - API経由でのデータ取得・更新
 */

import type { ShopImageKind } from "@/lib/shopImages";

/**
 * 出店者が編集可能なデータ
 *
 * 【編集権限】
 * - 出店者本人のみ編集可能
 * - 変更内容は運営承認が必要な場合がある
 *
 * 【バリデーション】
 * - 名前: 1-50文字
 * - 説明: 最大500文字
 * - 商品: 最大20個
 * - 画像: URL形式、サイズ制限
 */
export interface ShopEditableData {
  /** 店舗名 */
  name: string;

  /** 店主の名前 */
  ownerName: string;

  /** カテゴリー（選択式、運営が用意した選択肢から選ぶ） */
  category: string;
  categoryId?: string;
  categoryKey?: string;

  /** 取扱商品リスト */
  products: string[];

  /**
   * 商品名を翻訳して表示するとき（lib/i18n/shopTranslation.ts）の、翻訳後の名前 → 日本語の原文。
   * お気に入りは日本語の原文で保存するので、言語を切り替えても同じ商品として扱える
   */
  productOriginalNames?: Record<string, string>;

  /** 商品ごとの価格（任意） */
  productPrices?: Record<string, number | null>;

  /** 商品ごとの詳細（任意） */
  productDetails?: {
    name: string;
    imageUrl?: string;
    seasons?: ("spring_summer" | "summer_autumn" | "autumn_winter" | "winter_spring")[];
  }[];

  /** 季節をまたぐ取扱商品（春-夏） */
  seasonalProductsSpringSummer?: string[];

  /** 季節をまたぐ取扱商品（夏-秋） */
  seasonalProductsSummerAutumn?: string[];

  /** 季節をまたぐ取扱商品（秋-冬） */
  seasonalProductsAutumnWinter?: string[];

  /** 季節をまたぐ取扱商品（冬-春） */
  seasonalProductsWinterSpring?: string[];

  /** 店舗の説明文 */
  description: string;

  /** 出店スタイル（自由記述） */
  stallStyle?: string;

  /** 出店スタイルタグ（プリセット選択） */
  stallStyleTags?: string[];

  /** 出店予定・営業時間 */
  schedule: string;

  /** 出店者からのメッセージ（任意） */
  message?: string;

  /** おせっかいコメント（任意） */
  shopStrength?: string;

  /** お店の紹介文（出店者が書く平文、200字まで・任意）。店舗バナーの商品の上に出す。空なら何も出さない */
  introduction?: string;

  /** 決済方法 */
  paymentMethods?: string[];

  /** 雨天時対応 */
  rainPolicy?: string;

  /** 出店者の投稿1件 */
  activePosts?: {
    /** vendor_contents の id（ハートリアクション連携用） */
    id?: string;
    text: string;
    imageUrl?: string;
    expiresAt: string;
    createdAt: string;
  }[];

  /** 出店者の最新投稿（有効期限内のもの） */
  activePost?: {
    /** vendor_contents の id（ハートリアクション連携用） */
    id?: string;
    text: string;
    imageUrl?: string;
    expiresAt: string;
    createdAt?: string;
  };

  /** 店舗画像URL（将来の実装用） */
  images?: {
    /** メイン画像 */
    main?: string;
    /** メイン画像の種類（登録時のラベル）。未設定は普通の写真 */
    mainKind?: ShopImageKind;
    /** サムネイル画像 */
    thumbnail?: string;
    /** 追加画像（最大5枚） */
    additional?: string[];
  };

  /** SNSリンク */
  socialLinks?: {
    instagram?: string;
    facebook?: string;
    twitter?: string;
    website?: string;
  };

  /** 営業開始時間（例: "9:00"） */
  businessHoursStart?: string;

  /** 営業終了時間（例: "15:00"） */
  businessHoursEnd?: string;

  /** 最終更新日時（自動設定） */
  lastUpdated?: number;

  /** 更新者ID（将来の実装用） */
  updatedBy?: string;

  /** バナーのテーマカラー（プリセットキー） */
  themeColor?: "amber" | "green" | "orange" | "earth" | "navy" | "rose";

  /** キャッチコピー（20文字以内） */
  catchphrase?: string;
}

/**
 * 運営のみが管理するシステムデータ
 *
 * 【編集権限】
 * - 運営（管理者）のみ編集可能
 * - 出店者は閲覧のみ可能
 *
 * 【公平性の保証】
 * - position: 道路上の位置（変更不可）
 * - lat/lng: 緯度経度（変更不可）
 * - side: 北側/南側（変更不可）
 * - priority: 表示優先度（運営管理）
 */
export interface ShopSystemData {
  /** 店舗ID（一意、変更不可） */
  id: number;

  /** 出店者UUID（内部用） */
  vendorId?: string;

  /** 道路上の位置（0-149、変更不可） */
  position: number;

  /** 緯度（変更不可） */
  lat: number;

  /** 経度（変更不可） */
  lng: number;

  /** 丁目セクション（日曜市の区画、変更不可） */
  /** 丁目の名前（市の丁目 market_areas.label をそのまま使う）。市ごとに決まり、固定の一覧は持たない */
  chome?: string;

  /** 住所番号の本番号（「123-2」の 123）。運営管理。店舗詳細の住所表示に使う */
  officialNumber?: number;

  /** 住所番号の枝番（「123-2」の 2）。無ければ本番号だけを表示する */
  branchNumber?: number;

  /** 表示優先度（運営管理、将来の実装用） */
  priority?: number;

  /** 承認ステータス（将来の実装用） */
  approvalStatus?: 'pending' | 'approved' | 'rejected';

  /** 作成日時 */
  createdAt?: number;

  /**
   * この店に割り当てられている出店日（location_assignments.market_date）。
   * 当日かどうかの判定にだけ使う。割り当てが無い・日付が無い場合は undefined。
   */
  assignmentMarketDate?: string | null;
}

/**
 * 店舗の表示設定
 *
 * 【編集権限】
 * - 基本: 運営承認が必要
 * - visible のみ出店者が変更可能（即時反映）
 *
 * 【制限事項】
 * - イラストサイズは運営承認が必要
 * - カスタムSVGは運営承認が必要
 * - 公平性を損なう設定は不可
 */
export interface ShopDisplaySettings {
  /** 表示ON/OFF（出店者が変更可能、デフォルト: true） */
  visible?: boolean;

  /** イラスト設定（運営承認が必要） */
  illustration?: {
    /** イラストタイプ */
    type?: 'tent' | 'stall' | 'custom';
    /** サイズ（運営承認が必要） */
    size?: 'small' | 'medium' | 'large';
    /** カスタムカラー（運営承認が必要） */
    color?: string;
    /** 屋根の形。config/stallParts.ts のカタログから選ぶ（未指定は gable） */
    roof?: 'gable' | 'flat' | 'arch' | 'parasol';
    /** ひさしの柄。config/stallParts.ts のカタログから選ぶ（未指定は stripe） */
    awning?: 'stripe' | 'plain' | 'scallop';
  };

  /** 表示設定の承認ステータス（将来の実装用） */
  displayApprovalStatus?: 'pending' | 'approved' | 'rejected';
}

/**
 * 完全な店舗データ
 *
 * 【使用場面】
 * - 地図上での表示
 * - 店舗詳細の表示
 * - データ保存・取得
 *
 * 【データ取得】
 * - getShopData(shopId) で取得
 * - 内部で ShopEditableData + ShopSystemData + ShopDisplaySettings を統合
 *
 * 【後方互換性】
 * - 既存のコードは変更なしで動作
 * - 新しいフィールド（images, socialLinks, visible等）はすべてオプション
 */
export interface Shop
  extends ShopEditableData,
    ShopSystemData,
    ShopDisplaySettings {
  // 基本のフィールドは親インターフェースから継承

  /** カテゴリーの英語名（英語表示のときだけ付く。無ければ category を出す。運営が categories.name_en に入れる） */
  categoryEn?: string;
  // 後方互換性のため、新しいフィールドはすべてオプション（?付き）
  roadSide?: "north" | "south";
  /** このピンが属する公開中の市。開催回の確認を別の市へ引き継がない。 */
  marketId?: string;
  /** 出店者が登録した「出店しない日」のうち今日以降（"YYYY-MM-DD"、昇順）。無ければ undefined */
  closedDates?: string[];
  otherMarketLocations?: (Pick<Shop, "lat" | "lng" | "position" | "chome" | "roadSide" | "assignmentMarketDate"> & { marketId: string })[];
}

/** 位置が決まっていなくても公開できる店舗情報。地図座標は含まない。 */
export type ShopProfile = Omit<Shop, "position" | "lat" | "lng" | "otherMarketLocations" | "roadSide"> & {
  /** vendor_closed: 出店者が次の開催日を「出店しない日」に登録している */
  nextMarketStatus?: "scheduled" | "not_scheduled" | "unknown" | "market_closed" | "vendor_closed";
  /** nextMarketStatus を出した市（日曜市以外のときは、ラベルに市名を出す）。日曜市なら null */
  nextMarketLabel?: { name: string; weekday: number } | null;
  /** 次の日曜の出店場所が地図で確認できる。 */
  hasMapLocation?: boolean;
};

/**
 * 承認待ちの編集データ（将来の実装用）
 *
 * 出店者が編集した内容を一時保存し、運営承認後に本データに反映
 */
export interface ShopEditPending {
  /** 店舗ID */
  shopId: number;

  /** 編集データ（変更内容のみ） */
  editedData: Partial<ShopEditableData>;

  /** 表示設定の変更（ある場合） */
  displaySettings?: Partial<ShopDisplaySettings>;

  /** 編集者ID */
  editorId: string;

  /** 編集日時 */
  editedAt: number;

  /** 承認ステータス */
  status: 'pending' | 'approved' | 'rejected';

  /** 運営コメント */
  adminComment?: string;
}

/**
 * 編集可能なフィールドのリスト
 *
 * バリデーション・フォーム生成に使用
 */
export const EDITABLE_FIELDS: (keyof ShopEditableData)[] = [
  'name',
  'ownerName',
  'category',
  'products',
  'seasonalProductsSpringSummer',
  'seasonalProductsSummerAutumn',
  'seasonalProductsAutumnWinter',
  'seasonalProductsWinterSpring',
  'description',
  'stallStyle',
  'schedule',
  'message',
  'images',
  'socialLinks',
];

/**
 * 運営専用フィールドのリスト
 *
 * 出店者には編集不可
 */
export const SYSTEM_FIELDS: (keyof ShopSystemData)[] = [
  'id',
  'position',
  'lat',
  'lng',
  'chome',
  'officialNumber',
  'branchNumber',
  'priority',
  'approvalStatus',
  'createdAt',
];

/**
 * 表示設定フィールドのリスト
 *
 * visible 以外は運営承認が必要
 */
export const DISPLAY_FIELDS: (keyof ShopDisplaySettings)[] = [
  'visible',
  'illustration',
  'displayApprovalStatus',
];
