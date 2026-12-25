/** 2つの時刻が、日本時間で同じ日か */
export function isSameTokyoDay(a: Date, b: Date): boolean {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(a) === new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(b);
}

/** 日本時間の時・分を数字で（"23"・"59"）。ja-JP の format は「23時」のように単位を付けるので parts から取る */
function tokyoHourMinute(at: Date): { hour: string; minute: string } {
  const parts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  return {
    hour: parts.find((part) => part.type === 'hour')?.value ?? '',
    minute: parts.find((part) => part.type === 'minute')?.value ?? '',
  };
}

/**
 * 近況投稿の締切の一言（「あと30分」「あと3時間」「今日まで」「18時まで」「12/20まで」「終了」）。
 * 「日曜まで」の投稿は日曜の 23:59:59（日本時間）に切れるので、当日は「今日まで」と言う。
 */
export function formatDeadlineLabel(expiresAt?: string, now: Date = new Date()): string {
  if (!expiresAt) return '';

  const expiry = new Date(expiresAt);
  const diffMs = expiry.getTime() - now.getTime();

  if (Number.isNaN(expiry.getTime()) || diffMs <= 0) {
    return '終了';
  }

  if (isSameTokyoDay(now, expiry)) {
    const remainingMinutes = Math.ceil(diffMs / 60000);
    const remainingHours = Math.ceil(diffMs / 3600000);

    if (remainingMinutes <= 60) {
      const roundedMinutes = Math.max(10, Math.ceil(remainingMinutes / 10) * 10);
      return `あと${roundedMinutes}分`;
    }

    if (remainingHours <= 5) {
      return `あと${remainingHours}時間`;
    }

    const { hour, minute } = tokyoHourMinute(expiry);
    if (hour === '23' && minute === '59') {
      return '今日まで';
    }

    // 表示は今までどおり「18時まで」（分は出さない）
    const hourText = new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour: 'numeric',
    }).format(expiry);
    return `${hourText}まで`;
  }

  return `${new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
  }).format(expiry)}まで`;
}
