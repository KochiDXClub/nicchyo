import Image from "next/image";

/**
 * にちよさん（本家の画像）を、上半身のアップで丸く出す。
 * 小さな場所（ナビ・手順の絵）でも顔が読めるように、少し拡大して上から見せる。
 * 親の大きさ（className の w/h）に合わせて使う。
 */
export function GrandmaPortrait({
  className = "",
  priority = false,
}: {
  className?: string;
  /** ナビのように最初から見えている場所は true（遅延読み込みしない） */
  priority?: boolean;
}) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full ${className}`}>
      <Image
        src="/images/obaasan_transparent.webp"
        alt=""
        aria-hidden
        fill
        sizes="96px"
        priority={priority}
        className="origin-[50%_25%] scale-[1.9] object-contain"
      />
    </span>
  );
}
