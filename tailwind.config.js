/**
 * nicchyo のデザイントークン。
 *
 * ここに書いてあるのは「こうしたい」ではなく「いま実際にそうなっている」。
 * 値はプロダクトの画面（とくに privacy / support / analysis のように
 * 直近で作り込んだページ）から取っている。画面を直してトークンとズレたら、
 * ズレたほうではなくトークンを直す。
 *
 * 使い方の判断は docs/DESIGN_SYSTEM.md に書いてある。
 */
const brand = require('./lib/design/brandColors.json');
const illustratedBasemap = require("./lib/theme/illustrated-basemap-colors.json");

module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // ===== ブランド =====
        // base はページの地。html/body にも同じ値が入っている（globals.css）
        'nicchyo-base':       brand.base,
        // ink は文字の基準色。濃淡は色を足さずに不透明度で作る（/70 /55 /40）
        'nicchyo-ink':        brand.ink,
        // primary（緑）は面ではなく「しるし」に使う色。引用線・箇条書きの点・選択中の印
        'nicchyo-primary':    brand.primary,
        'nicchyo-accent':     brand.accent,
        'nicchyo-soft-green': brand.softGreen,

        // ===== B「イラスト中心」：絵と同じ色を、面にもそのまま使う =====
        // 絵の輪郭は ink（#3A3A3A）の太め線。色は薄めずフルの強さで、クリーム地に置く
        sun:    { DEFAULT: '#FFDE59', soft: '#FFF3C4' },
        leaf:   { DEFAULT: '#7ED957', deep: '#3E9B3A', soft: '#DDF5C6' },
        citrus: { DEFAULT: '#F59A23', soft: '#FFE3C2' },
        tomato: { DEFAULT: '#E8553D', soft: '#FFD9D1' },
        sky:    { DEFAULT: '#BFE6F5', soft: '#E3F4FB' },

        // ===== 主色（amber） =====
        // 面と主ボタンはこちら。ブランドの緑とは役割が違う
        amber: {
          50:  '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          300: '#fcd34d',
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
          900: '#78350f',
        },
        orange: {
          300: '#fdba74',
          400: '#fb923c',
          500: '#f97316',
          600: '#ea580c',
        },

        // ===== 文字（暖色の灰）=====
        // ink の不透明度では暗さが足りない長文用。privacy など読み物の本文と補足
        'nicchyo-body':  '#5C574F',
        'nicchyo-muted': '#756D63',

        // ===== 茶（活動ページ）=====
        // 活動紹介の見出し・リンク・チップ。900 > 700 > 500 の順に濃い
        earth: {
          100: '#efe1ce',
          500: '#8a5129',
          700: '#5b3015',
          900: '#4c2810',
        },

        // ===== 罫 =====
        // 白い面の上と、クリーム地の上とで罫の色が違う。混ぜると濁る
        line: {
          DEFAULT: 'rgba(58,58,58,0.07)', // 白い面の上（カードの縁・区切り）
          warm:    '#EADFCB',             // クリーム地の上（ヘッダーの下端など）
        },

        // ===== セマンティック =====
        favorite: {
          bg:   '#fff1f2',
          fg:   '#be123c',
          line: '#fecdd3',
        },
        ai: {
          bg:   '#fff1f2',
          fg:   '#e11d48',
          line: '#fecdd3',
        },
        info: {
          bg:   '#eff6ff',
          fg:   '#1d4ed8',
          line: '#bfdbfe',
        },
        // 目標に対する達成度合い（管理画面「コード健康診断」など、指標を良否で見せる場面）
        status: {
          good: {
            bg:   '#f0fdf4',
            fg:   '#15803d',
            line: '#bbf7d0',
          },
          warning: {
            bg:   '#fffbeb',
            fg:   '#b45309',
            line: '#fde68a',
          },
          critical: {
            bg:   '#fef2f2',
            fg:   '#b91c1c',
            line: '#fecaca',
          },
        },

        // ===== 面 =====
        'market-map': {
          illustrated: illustratedBasemap,
          'calendar-dash': '#e0a92c',
          'highlight': '#f1e4cc',
          'active-chip': '#f2b45a',
          'photo-frame': '#e08a3c',
          'card-ground': '#f5ead3',

          ground: '#F3E9D3',
          road: '#DCD2BC',
          dash: '#F0C64A',
        },
        wood: {
          'shadow': '#78460a',
          'edge': '#8b5e34',
          'light': '#ddb57a',
          'dark': '#c99a5b',
          'ink': '#2c1f0c',
          'rope-shadow': '#50320a',
          'sign-shadow': '#583a0a',
          'deep-shadow': '#281c0a',
          'label': '#8a6324',
        },
        device: {
          'frame': '#2f2f2f',
          'edge': '#555555',
          'control': '#f1f5f9',
          'muted': '#475569',
          'line': '#e2e8f0',
          'ink': '#0f172a',
          'caption': '#64748b',
          'surface': '#f8fafc',
          'text': '#1e293b',
          'placeholder': '#94a3b8',
        },
        surface: {
          'parchment': '#eadfc6',
          'paper': '#ece5d6',
          'paper-line': '#f1ebdd',

          // 地より一段明るい面。カードが白のとき、その下に敷く帯に使う
          warmwhite: '#FEFCE8',
        },
      },

      // 端末の切り欠き・ホームインジケータ。globals.css の :root が実際の値を入れる。
      // これが無いと pt-safe-top / pb-safe-bottom はクラス名だけあって CSS が出ない
      spacing: {
        tap:     '44px',  // 押せる大きさの最小
        gutter:  '16px',  // 画面の左右
        stack:   '12px',  // 要素どうしの間
        section: '40px',  // まとまりどうしの間
        'safe-top':    'var(--safe-top, 0px)',
        'safe-bottom': 'var(--safe-bottom, 0px)',
      },

      // 文字の大きさ。本文は 16px 未満を作らない（xs=14 は注記だけ）。
      // 見出しは本文との差をはっきりつけ、行間は日本語向けに広め
      fontSize: {
        xs:   ['0.875rem', { lineHeight: '1.5' }],   // 14 注記・バッジ
        sm:   ['1rem',     { lineHeight: '1.7' }],   // 16 本文（最小）
        base: ['1.0625rem', { lineHeight: '1.7' }],  // 17 読ませる本文
        lg:   ['1.25rem',  { lineHeight: '1.5' }],   // 20 小見出し
        xl:   ['1.5rem',   { lineHeight: '1.35' }],  // 24 見出し
        '2xl': ['1.75rem', { lineHeight: '1.3' }],   // 28
        '3xl': ['2.125rem', { lineHeight: '1.2' }],  // 34
        '4xl': ['2.625rem', { lineHeight: '1.15' }], // 42 ヒーロー
        '5xl': ['3.25rem', { lineHeight: '1.1' }],   // 52
      },

      // 余白の段階と、押せる大きさ。tap は指で押せる最小（44px）
      minHeight: { tap: '44px' },
      minWidth:  { tap: '44px' },
      borderWidth: { 3: '3px' },

      fontFamily: {
        // Mochiy Pop One は app/layout.tsx の next/font が --font-mochiy に入れる
        display: ['var(--font-mochiy)', '"Zen Kaku Gothic New"', 'sans-serif'],
        sans: [
          '"Zen Kaku Gothic New"',
          '"Hiragino Kaku Gothic ProN"',
          '"Hiragino Sans"',
          'Meiryo',
          'sans-serif',
        ],
      },

      borderRadius: {
        chip:  '9999px', // チップ・主ボタン
        btn:   '16px',   // フォームの中など、丸くしすぎたくないボタン
        card:  '24px',   // カード
        tile:  '28px',   // 絵のタイル（カテゴリ・操作）
        panel: '24px',   // 画面に固定されるパネル
        sheet: '32px',   // 下から出るシートの上端
      },

      boxShadow: {
        // シール風：影をぼかさず、輪郭と同じ色でぺたっと落とす。押すと沈む
        sticker:    '0 4px 0 #3A3A3A',
        'sticker-sm': '0 2px 0 #3A3A3A',
        // 触れる小物（チップ・小さいボタン）
        chip: '0 1px 2px rgba(58,58,58,0.06)',
        // 面。地の上にカードを置くときの既定
        card: '0 2px 8px rgba(58,58,58,0.06), 0 1px 2px rgba(58,58,58,0.04)',
        // そのページで主役の面をひとつだけ持ち上げる。多用すると効かなくなる
        lift: '0 1px 2px rgba(58,58,58,0.04), 0 18px 40px -28px rgba(146,64,14,0.5)',
        // 地から浮いているもの（固定パネル・ポップオーバー）
        float: '0 18px 48px rgba(102,58,20,0.08)',
        // 押せることを主張するボタン
        pop: '0 4px 10px rgba(146,64,14,0.12), 0 2px 4px rgba(146,64,14,0.08)',
      },

      transitionTimingFunction: {
        // 開く・閉じるに使う。線形だと安っぽく見える
        'out-soft': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
