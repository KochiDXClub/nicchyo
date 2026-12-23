import type { Locale } from '@/lib/i18n/config';

/** map_landmarks.category。店舗以外のスポットの種別 */
export type LandmarkCategory = 'transit' | 'landmark' | 'restroom' | 'rest';

export type LandmarkTransitMode = 'tram' | 'jr';

/**
 * map_landmarks の1行。マップに描く画像（url/widthPx/heightPx）に加えて、
 * スポットカード・おでかけサポートで使う属性を持つ。
 * 追加属性は省略可能（古いテストデータやスナップショット由来の値に合わせる）。
 */
export type Landmark = {
  key: string;
  name: string;
  description: string;
  /** 英語名・英語の説明（管理画面で編集。未登録なら付かない）。表示する言語への切り替えは localizeLandmark で行う */
  nameEn?: string;
  descriptionEn?: string;
  url: string;
  lat: number;
  lng: number;
  widthPx: number;
  heightPx: number;
  showAtMinZoom: boolean;
  /** 人など、タップやラベル表示の対象にしない地図イラスト */
  decorative?: boolean;
  /** 未指定なら landmark（電停・駅は key の規約から判定する） */
  category?: LandmarkCategory;
  transitMode?: LandmarkTransitMode;
  /** 乗り入れ路線 */
  lines?: string[];
  /** 「屋根あり」「多目的あり」などの条件タグ */
  tags?: string[];
  notes?: string;
  externalUrl?: string;
  photoUrl?: string;
  photoCredit?: string;
  photoLandmark?: { label: string; note?: string };
  /** 利用できる時間帯（'HH:MM'）。未設定なら終日 */
  openFrom?: string;
  openUntil?: string;
  /** false のものはマップに常時描画しない（おでかけサポート時のみ表示） */
  showOnMap?: boolean;
  /** 座標を実測・確認済みか */
  verified?: boolean;
};

/**
 * 表示する言語の名前・説明にそろえる。英語が未登録の項目は日本語のまま出す。
 * 画面側は name / description だけを読めばよいように、英語の列はここで取り除く。
 */
export function localizeLandmark(landmark: Landmark, locale: Locale): Landmark {
  const { nameEn, descriptionEn, ...rest } = landmark;
  if (locale !== 'en') return rest;
  return { ...rest, name: nameEn || rest.name, description: descriptionEn || rest.description };
}

/** マップに常時描画するランドマークだけを返す */
export function filterMapVisibleLandmarks(landmarks: Landmark[]): Landmark[] {
  return landmarks.filter((landmark) => landmark.showOnMap !== false);
}
