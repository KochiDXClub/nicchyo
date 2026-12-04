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
        // ===== A案 写真中心: 深い緑 × クリーム =====
        // 写真を主役にするため、面は深緑とクリームの2色に絞る。
        forest: {
          DEFAULT: '#14402B', // 主ボタン・ナビ・見出しの色
          deep:    '#0B2A1B', // 写真の上のスクリム・押下
          mid:     '#1F5A3C', // 面の濃淡
          soft:    '#DCE8DC', // 淡い緑の面・チップ
        },
        cream: {
          DEFAULT: '#FBF5E6', // ページの地
          raised:  '#FFFDF6', // カード・シート
          line:    '#E6DCC3', // 罫
        },
        sun: '#F5B83D', // 小さなしるし（番号・星・強調）だけに使う

        // ===== ブランド =====
        // base はページの地。html/body にも同じ値が入っている（globals.css）
        'nicchyo-base':       '#FBF5E6',
        // ink は文字の基準色。濃淡は色を足さずに不透明度で作る（/70 /55 /40）
        'nicchyo-ink':        '#1C2A22',
        // primary（緑）は面ではなく「しるし」に使う色。引用線・箇条書きの点・選択中の印
        'nicchyo-primary':    '#7ED957',
        'nicchyo-accent':     '#FFDE59',
        'nicchyo-soft-green': '#A0D7A7',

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
        // 間隔のスケール（A案）。4の倍数。tap = 押せる最小の大きさ
        'tap':   '2.75rem', // 44px
        'gutter': '1rem',   // 画面の左右 16px
        'section': '2rem',  // 区画の間 32px
        'safe-top':    'var(--safe-top, 0px)',
        'safe-bottom': 'var(--safe-bottom, 0px)',
      },

      // 型のスケール（A案）。本文は16px以上。12px/11px の文字は作らない
      fontSize: {
        xs:   ['0.875rem', { lineHeight: '1.25rem' }],  // 14px 補足ラベルだけ
        sm:   ['1rem',     { lineHeight: '1.5rem' }],   // 16px 本文の最小
        base: ['1rem',     { lineHeight: '1.625rem' }], // 16px 本文
        lg:   ['1.125rem', { lineHeight: '1.75rem' }],  // 18px 強調本文・ボタン
        xl:   ['1.375rem', { lineHeight: '1.75rem' }],  // 22px 小見出し
        '2xl':['1.75rem',  { lineHeight: '2.125rem' }], // 28px 見出し
        '3xl':['2.25rem',  { lineHeight: '2.5rem' }],   // 36px 画面の主見出し
        '4xl':['3rem',     { lineHeight: '1.05' }],     // 48px 写真の上の大見出し・番号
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
        btn:   '16px',   // フォームの中のボタン
        card:  '28px',   // 写真カード（A案: 大きく丸く）
        panel: '24px',   // 画面に固定されるパネル
        sheet: '32px',   // 下から出るシートの上端
      },

      boxShadow: {
        // 触れる小物（チップ・小さいボタン）
        chip: '0 1px 2px rgba(58,58,58,0.06)',
        // 面。地の上にカードを置くときの既定
        card: '0 2px 8px rgba(58,58,58,0.06), 0 1px 2px rgba(58,58,58,0.04)',
        // そのページで主役の面をひとつだけ持ち上げる。多用すると効かなくなる
        lift: '0 1px 2px rgba(58,58,58,0.04), 0 18px 40px -28px rgba(146,64,14,0.5)',
        // 地から浮いているもの（固定パネル・ポップオーバー）
        float: '0 18px 48px rgba(102,58,20,0.08)',
        // 押せることを主張するボタン
        // 写真カード・主ボタン（A案）
        photo: '0 10px 30px -12px rgba(11,42,27,0.55)',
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
