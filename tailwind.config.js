/**
 * nicchyo のデザイントークン（実験 C「情報を極限まで絞る」版）。
 *
 * 方針: ほぼ白とほぼ黒の地に、アクセントはブランドの緑ひとつだけ（1画面に1回）。
 * 影・グラデ・カードの縁取りは外す。本文は16px以上、押せるものは44px以上。
 * 数字（時間・距離・店数）は text-fig-* で大きく見せる。
 *
 * 以下は元の説明:
 *
 * ここに書いてあるのは「こうしたい」ではなく「いま実際にそうなっている」。
 * 値はプロダクトの画面（とくに privacy / support / analysis のように
 * 直近で作り込んだページ）から取っている。画面を直してトークンとズレたら、
 * ズレたほうではなくトークンを直す。
 *
 * 使い方の判断は docs/DESIGN_SYSTEM.md に書いてある。
 */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // 文字の段階。xs と sm も 14/16px 以上にして、小さい字が画面に出ないようにする
    fontSize: {
      xs:   ['0.875rem', { lineHeight: '1.4' }],   // 14px ラベル・注記だけ
      sm:   ['1rem',     { lineHeight: '1.6' }],   // 16px 本文の下限
      base: ['1rem',     { lineHeight: '1.6' }],   // 16px 本文
      lg:   ['1.125rem', { lineHeight: '1.5' }],   // 18px
      xl:   ['1.375rem', { lineHeight: '1.35' }],  // 22px 見出し
      '2xl': ['1.75rem', { lineHeight: '1.25' }],  // 28px
      '3xl': ['2.25rem', { lineHeight: '1.15' }],  // 36px
      '4xl': ['2.75rem', { lineHeight: '1.1' }],   // 44px
      '5xl': ['3.5rem',  { lineHeight: '1.05' }],  // 56px
      // 大きな数字。時間・距離・店数に使う（font-display と組にする）
      'fig-md': ['2.5rem', { lineHeight: '1', letterSpacing: '-0.02em' }],
      'fig-lg': ['4rem',   { lineHeight: '1', letterSpacing: '-0.03em' }],
      'fig-xl': ['6rem',   { lineHeight: '0.95', letterSpacing: '-0.04em' }],
    },
    extend: {
      // 押せる大きさの下限（44px）。ふだんは tap、主ボタンは tap-lg
      minHeight: { tap: '44px', 'tap-lg': '56px' },
      minWidth:  { tap: '44px' },
      colors: {
        // ===== ブランド =====
        // base はページの地。html/body にも同じ値が入っている（globals.css）
        'nicchyo-base':       '#FFFFFF',
        // ink は文字の基準色。濃淡は色を足さずに不透明度で作る（/70 /55 /40）
        'nicchyo-ink':        '#111111',
        // primary（緑）は面ではなく「しるし」に使う色。引用線・箇条書きの点・選択中の印
        'nicchyo-primary':    '#7ED957',
        'nicchyo-accent':     '#FFDE59',
        'nicchyo-soft-green': '#E3F5DA',

        // ===== 主色（amber） =====
        // 面と主ボタンはこちら。ブランドの緑とは役割が違う
        amber: {
          50:  '#F7F7F5',
          100: '#EFEFEC',
          200: '#E2E2DE',
          300: '#C9C9C4',
          400: '#8E8E89',
          500: '#555552',
          600: '#111111',
          700: '#111111',
          800: '#111111',
          900: '#000000',
        },
        orange: {
          300: '#C9C9C4',
          400: '#8E8E89',
          500: '#555552',
          600: '#111111',
        },

        // ===== 罫 =====
        // 白い面の上と、クリーム地の上とで罫の色が違う。混ぜると濁る
        line: {
          DEFAULT: 'rgba(17,17,17,0.12)', // 白い面の上（カードの縁・区切り）
          warm:    '#E6E6E2',             // クリーム地の上（ヘッダーの下端など）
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
          'parchment': '#EFEFEC',
          'paper': '#F7F7F5',
          'paper-line': '#E6E6E2',

          // 地より一段明るい面。カードが白のとき、その下に敷く帯に使う
          warmwhite: '#F7F7F5',
        },
      },

      // 端末の切り欠き・ホームインジケータ。globals.css の :root が実際の値を入れる。
      // これが無いと pt-safe-top / pb-safe-bottom はクラス名だけあって CSS が出ない
      spacing: {
        // 余白の段階（画面の左右は gutter、ブロックの間は block）
        gutter: '20px',
        block: '40px',
        'safe-top':    'var(--safe-top, 0px)',
        'safe-bottom': 'var(--safe-bottom, 0px)',
      },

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
        btn:   '16px',   // 角のあるボタン
        card:  '16px',   // 面（縁も影も無いので、角丸は控えめ）
        panel: '16px',   // 画面に固定されるパネル
        sheet: '28px',   // 下から出るシートの上端
      },

      // 影は使わない。固定パネルだけ、地図の上で読めるように細い輪郭を付ける
      boxShadow: {
        chip: 'none',
        card: 'none',
        lift: 'none',
        float: '0 0 0 1px rgba(17,17,17,0.14)',
        pop: 'none',
      },

      transitionTimingFunction: {
        // 開く・閉じるに使う。線形だと安っぽく見える
        'out-soft': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
