import { brandColors } from "@/lib/design/brandColors";

/**
 * イラスト（components/ui/illustrations.tsx・symbols.tsx）で使う絵の色。
 * 絵の具の色そのもので、サイト全体の色トークン（tailwind.config.js）とは別に、
 * 絵の中だけで使う色をここに集める。コンポーネントには hex を直書きしない。
 */
export const ill = {
  leaf: "#3E9B3A",
  lavender: "#8E6BC1",
  woodDark: "#A7743A",
  steel: "#B7BEC9",
  wood: "#C98F4E",
  mintSoft: "#DDF5C6",
  skySoft: "#E3F4FB",
  mistSoft: "#E4E9F0",
  lilacSoft: "#E7DDF5",
  vermilion: "#E8553D",
  sand: "#EBDDB8",
  orange: "#F59A23",
  peachSoft: "#FFE3C2",
  creamYellow: "#FFF3C4",
  /** 輪郭の黒（ハート・地図の絵と同じ） */
  ink: brandColors.ink,
  /** 面の白（ハイライト・カード） */
  paper: "#FFFFFF",
} as const;
