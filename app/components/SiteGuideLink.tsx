import Link from "next/link";
import { Info } from "lucide-react";

export default function SiteGuideLink() {
  return (
    <Link
      href="/about/site"
      className="inline-flex min-h-tap items-center gap-2 rounded-btn text-base font-bold text-forest underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sun"
    >
      <Info aria-hidden className="h-5 w-5" />
      このサイトの運営とデータ
    </Link>
  );
}
