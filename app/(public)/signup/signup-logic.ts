
/**
 * Determines a smart placeholder for the user's name based on the current time and locale.
 *
 * @param date The current date object.
 * @param locale The user's locale string (e.g., 'ja-JP', 'en-US').
 * @returns A context-aware placeholder string.
 */
export function getSmartNamePlaceholder(date: Date, locale: string = 'ja'): string {
  const hour = date.getHours();
  const isJapanese = locale.startsWith('ja');

  // Time ranges
  const isEarlyMorning = hour >= 4 && hour < 9;
  const isMorningMarket = hour >= 9 && hour < 12;
  const isLunchTime = hour >= 12 && hour < 15;
  const isAfternoon = hour >= 15 && hour < 18;

  if (isJapanese) {
    if (isEarlyMorning) return "早起き 太郎";
    if (isMorningMarket) return "朝市 花子";
    if (isLunchTime) return "食べ歩き 次郎";
    if (isAfternoon) return "お土産 三郎";
    return "日曜 太郎";
  } else {
    // English / International
    if (isEarlyMorning) return "Early Bird Taro";
    if (isMorningMarket) return "Market Hanako";
    if (isLunchTime) return "Foodie Jiro";
    if (isAfternoon) return "Souvenir Saburo";
    return "Sunday Taro";
  }
}

/**
 * 新規登録（supabase.auth.signUp）のエラーを、画面に出す日本語にする。
 * Supabase のメッセージは英語なので、そのまま出さない。分からないものは一般的な文言にする。
 */
export function signUpErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  switch (error?.code) {
    case "weak_password":
      return "パスワードが短いか、かんたんすぎます。もっと長く、推測されにくいものにしてください。";
    case "user_already_exists":
    case "email_exists":
      return "このメールアドレスはすでに登録されています。ログインしてください。";
    case "email_address_invalid":
      return "メールアドレスの形が正しくありません。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "短い時間に何度も送られました。しばらく待ってから、もう一度お試しください。";
    case "captcha_failed":
      return "認証を確認できませんでした。もう一度認証してから送ってください。";
    case "signup_disabled":
      return "いまは新しい登録を受け付けていません。";
    default:
      return "アカウントを作成できませんでした。時間をおいて、もう一度お試しください。";
  }
}
