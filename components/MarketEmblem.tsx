/**
 * nicchyo のしるし。日曜の太陽（緑）と、屋台の日よけ。
 * 線は黒ひとつ、色は緑ひとつだけ。トップページの中央に置く。
 */
export default function MarketEmblem({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="120" cy="62" r="42" fill="#7ED957" stroke="none" />
      <path d="M30 176h180" />
      <path d="M44 176V104M196 176V104" />
      <path d="M32 104 52 70h136l20 34z" fill="#fff" />
      <path d="M72 70 66 104M104 70l-2 34M136 70l2 34M168 70l6 34" strokeWidth={5} />
      <path d="M32 104q10 14 20 0q10 14 20 0q10 14 20 0q10 14 20 0q10 14 20 0q10 14 20 0q10 14 20 0q10 14 20 0" strokeWidth={5} />
    </svg>
  );
}
