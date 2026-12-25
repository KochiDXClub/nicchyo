import SiteGuideLink from "@/app/components/SiteGuideLink";
import React from "react";
import Link from "next/link";

import NavigationBar from "@/app/components/NavigationBar";
import AnalyticsOptOutToggle from "./AnalyticsOptOutToggle";

export const metadata = {
  title: "プライバシーポリシー",
  description:
    "nicchyo がお預かりする情報、外部へ送信している情報、位置情報の取り扱い、アクセス解析の停止方法についてご説明いたします。",
};

/** 内容を改めたときは、この日付も更新してください */
const LAST_UPDATED = "2026年12月25日";

type Destination = {
  name: string;
  service: string;
  sends: string;
  purpose: string;
};

const destinations: Destination[] = [
  {
    name: "Google LLC",
    service: "Google アナリティクス",
    sends:
      "ご覧になったページ、地図やお店に対する操作、位置情報の許可をお尋ねしたときに許可されたかどうか、ブラウザの種類、おおよその地域、Google が発行する識別子",
    purpose: "ご利用状況の把握とサービスの改善",
  },
  {
    name: "OpenFreeMap／CARTO",
    service: "地図の背景",
    sends: "表示している地図の範囲（どのあたりをご覧になっているか）、IP アドレス",
    purpose: "地図の背景画像の配信",
  },
  {
    name: "OpenAI",
    service: "AI相談・マップの案内",
    sends:
      "ご相談で入力・お話しいただいた内容（LINE 公式アカウントからのご相談を含みます。LINE からのご相談では、電話番号・メールアドレスとおぼしき部分を送信前に伏せています）、添えていただいたお写真、ご案内に必要な店舗の情報",
    purpose: "ご相談への回答文の作成",
  },
  {
    name: "Anthropic",
    service: "AI相談・マップの案内・出店者向けのご相談（運営が Claude のモデルを選んだ機能のみ）",
    sends:
      "ご相談で入力・お話しいただいた内容（LINE 公式アカウントからのご相談、出店者の方のご相談を含みます。LINE からのご相談では、電話番号・メールアドレスとおぼしき部分を送信前に伏せています）、添えていただいたお写真、ご案内に必要な店舗の情報",
    purpose: "ご相談への回答文の作成",
  },
  {
    name: "Google LLC",
    service: "Google Fonts（書体の配信）",
    sends: "IP アドレス、ブラウザの種類、どのページからのお求めか",
    purpose: "画面に使う書体の配信",
  },
  {
    name: "Vercel／Supabase",
    service: "サーバー・データベース",
    sends: "接続に伴う通信記録（IP アドレスなど）",
    purpose: "サービスの稼働と保守",
  },
  {
    name: "Upstash",
    service: "送りすぎを防ぐ回数の制限",
    sends: "接続元の IP アドレス（回数を数えるためだけに用い、制限の期間が過ぎると消えます）",
    purpose: "短い間に多くの送信が届くことを防ぎ、サービスを安定して動かすため",
  },
  {
    name: "nicchyo 運営（当サービス）",
    service: "丁目ごとの混み具合の集計（サーバーは Vercel、データベースは Supabase）",
    sends:
      "位置情報を許可された方がいらっしゃる丁目の区分（一丁目〜七丁目・会場の外・不明。緯度・経度は含みません）、接続に伴う IP アドレス",
    purpose: "丁目ごとの混み具合の集計と公開、送りすぎの防止",
  },
];

const policySections = [
  { id: "data-collected", label: "お預かりしている情報" },
  { id: "location", label: "位置情報の取り扱い" },
  { id: "microphone", label: "音声入力（マイク）の取り扱い" },
  { id: "external-services", label: "外部への送信" },
  { id: "analytics-settings", label: "アクセス解析を止める" },
  { id: "data-purpose", label: "情報の使いみち" },
  { id: "retention", label: "第三者への提供と保存期間" },
  { id: "privacy-contact", label: "お問い合わせ窓口" },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-nicchyo-base pb-28">
      <header className="sticky top-0 z-10 border-b border-line-warm bg-nicchyo-base/90 px-5 py-4 backdrop-blur">
        <div className="mx-auto max-w-[38rem]">
          <p className="text-sm font-medium text-nicchyo-body">プライバシーポリシー</p>
        </div>
      </header>

      <main className="mx-auto max-w-[38rem] px-5">
        {/* 導入 */}
        <div className="pb-8 pt-4">
          <SiteGuideLink />
          <h1 className="mt-3 text-[1.6rem] font-bold leading-[1.55] tracking-[-0.01em] text-nicchyo-ink sm:text-[1.875rem]">
            プライバシーポリシー
          </h1>
          <p className="mt-6 text-[0.95rem] leading-[1.95] text-nicchyo-body">
            nicchyo（以下「当サービス」といいます）は、高知・日曜市を初めて訪れる方をご案内するための地図サービスです。
            会員登録をしなくてもお使いいただけ、その場合にお名前やご連絡先を頂戴することはございません。
            このページでは、どのような情報を、何のために、どこへ送っているのかを具体的にご説明いたします。
            位置情報とマイクは、お使いになる場面でのみ許可をお尋ねいたします。
          </p>
        </div>

        <nav aria-labelledby="privacy-contents" className="mb-8 rounded-card bg-white p-5 ring-1 ring-line sm:p-6">
          <h2 id="privacy-contents" className="font-bold text-nicchyo-ink">知りたい項目へ</h2>
          <ul className="mt-2 grid gap-x-5 sm:grid-cols-2">
            {policySections.map(({ id, label }) => (
              <li key={id}>
                <a href={`#${id}`} className="inline-flex min-h-11 items-center rounded-btn text-sm font-semibold text-nicchyo-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nicchyo-primary">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* 中心にある約束 */}
        <div className="border-l-[3px] border-nicchyo-primary pl-5 sm:pl-6">
          <p className="text-[1.05rem] font-bold leading-[1.9] text-nicchyo-ink sm:text-[1.15rem]">
            現在地の緯度・経度は、地図の表示には端末の中だけで使います。
            AI に相談されたときだけお預かりし、外部へは緯度・経度そのものではなく
            「会場のあたりにいらっしゃるか」と「近くの施設まで徒歩何分か」をお伝えします。
          </p>
          <p className="mt-3 text-[0.95rem] leading-[1.9] text-nicchyo-body">
            このほか、日曜市の開催中は、混み具合を知るために「何丁目のあたりか」の区分だけを、
            地図を開いている端末から自動で当サービスのサーバーへ送り、
            お名前や端末の識別子を付けずに件数として数えることがあります。
            地図に出るご案内を閉じられるまでは送りません。アクセス解析を止めると、この送信も止まります。
          </p>
        </div>

        <div className="mt-14 space-y-14">
          <Section id="data-collected" number={1} title="お預かりしている情報">
            <Detail term="ご覧になったページの記録（自動）">
              ページのアドレス、滞在時間、日付、ブラウザごとに割り当てるランダムな識別子（Cookie{" "}
              <Code>nicchyo_visitor_id</Code>。保存期間は1年）、およびログイン中の場合はその役割（出店者・運営など）を
              お預かりしております。どのページがよくご覧いただいているかを知り、
              ご案内を作り直すために用いるもので、お名前と結び付くことはございません。
            </Detail>
            <Detail term="ページの表示速度の記録（自動）">
              ページを開いたときの表示の速さ（最初の描画・最大の描画・操作への反応・画面のずれなど）と、
              そのページのアドレス（検索の文字や個人を示す値は含みません）、日付をお預かりしております。
              ブラウザの識別子や IP アドレスは持たず、個人をたどることはできません。
              運営がページの表示を改善するために用い、保存から180日たつと削除いたします。
              アクセス解析を止めている端末からは送りません（「5. アクセス解析を止める」）。
            </Detail>
            <Detail term="お店への反応の記録（自動）">
              どのお店のカードが表示され、押されたかをお預かりしております。あわせて接続元の IP
              アドレスを記録いたしますが、これは同じ操作の重複や不正な送信を見分けるためのもので、
              個人の特定には用いません。
            </Detail>
            <Detail term="お店が開かれた回数（自動）">
              お店の詳細が開かれたことを、お店ごとに数えております。お預かりするのは、
              どのお店が、どこから（地図・検索・そのほか）、いつ開かれたかと、
              同じタブで続けて開かれた2つのお店の組だけで、
              ブラウザの識別子や IP アドレスなど、個人をたどれる値は含みません。
              同じブラウザのタブで同じお店を開き直しても、数えるのは1回です。
              出店者の方が、ご自身のお店がどれくらい見られているかを知るために用います。
              続けて開かれた2つのお店の組は、開いた順番の全体は残さず、週ごとの件数としてだけ数え、
              一定の件数に届いた組だけを「一緒に見られたお店」のご案内に用います。
            </Detail>
            <Detail term="機能の利用回数と、お使いの言語の件数（自動）">
              地図・AI相談・検索・お店の詳細のうち、どれが使われたかを、日ごとに機能別の件数として数えております。
              同じブラウザのタブで同じ機能を何度お使いになっても、数えるのは1回です。
              また、ページを開いてから3分たったときに表示していた言語（日本語・英語）と、
              それまでに言語を切り替えられたかどうかを、日ごとの件数として数えております。
              3分より前にページを離れられた場合は数えません。
              いずれも残るのは日付ごとの件数だけで、ブラウザの識別子、IP アドレス、時刻、緯度・経度など、
              個人をたどれる値は含みません。どの機能や言語がよく使われているかを知り、ご案内を改善するために用います。
              なお、送りすぎを防ぐため、接続元の IP アドレスを回数の制限にのみ一時的に用います。
              この IP アドレスは件数とは結び付けず、回数の制限の期間が過ぎると消えます。
              アクセス解析を止めている端末からは、これらの件数も送りません。
            </Detail>
            <Detail term="位置情報の許可の件数（自動）">
              位置情報の許可を初めてお尋ねしたときに、「許可された」か「許可されなかった」かを、
              Google アナリティクスへ送って数えております。送るのは許可・不許可の別だけで、緯度・経度は送りません。
              ただし Google アナリティクスの仕組みにより、ほかの記録と同じく、
              Google が発行する識別子とあわせて送られます（「4. 外部への送信」）。
              この件数は、現在地のご案内を改善するために用います。
              アクセス解析を止めている端末からは送りません（「5. アクセス解析を止める」）。
            </Detail>
            <Detail term="丁目ごとの混み具合の件数（自動）">
              位置情報を許可された方が日曜市の開催中に地図を開いているとき、いらっしゃる丁目の区分
              （一丁目〜七丁目・会場の外・不明）だけを、10分に多くて1回、自動で当サービスのサーバーへ送り、
              10分ごと・丁目ごとの件数として数えることがあります。
              緯度・経度や、ブラウザの識別子は集計に用いず、保存もいたしません。集計として保存するのは件数だけです。
              詳しくは「2. 位置情報の取り扱い」をご覧ください。
            </Detail>
            <Detail term="検索の記録（自動）">
              検索欄にご入力いただいたことば、見つかったお店の数、日時をお預かりしております。
              どのようなものが探されているかを出店者の方にお伝えし、ご案内を改善するために用います。
              ブラウザの識別子や IP アドレスなど、個人をたどれる値は含みません。
              ことばそのものを見ることができるのは運営の管理者だけで、出店者の方には、
              2回以上検索されたことばとその回数だけをお伝えしております。
              自由にご入力いただくことばのため、お名前や電話番号は検索欄に入力なさらないようお願いいたします。
              保存から90日たつと削除いたします。「5. アクセス解析を止める」で記録を止めることもできます。
            </Detail>
            <Detail term="AI へのご相談の記録（自動）">
              <strong className="font-semibold text-nicchyo-ink">
                ご相談の内容そのものは保存しておりません。
              </strong>
              お預かりするのは、そこから取り出したことば、ご相談の種類、
              「会場のあたりにいらっしゃるか」の区分で、
              どのようなお困りごとが多いかを知るために用います。
              ブラウザの識別子や接続元の IP アドレスは、この記録に含めておりません。
              過去に保存していたブラウザの識別子は保存から90日たつと消し、この記録の行は保存から1年たつと削除いたします。
              ただし、不適切な内容と判定されたご相談に限り、繰り返しを防ぐため、
              接続元の IP アドレス、ブラウザごとの識別子、伏せ字にした文の一部をお預かりし、90日たつと消します。
              なお、お写真を添えてご相談いただいた場合、お写真そのものは保存しておりません。
              回答が役に立たなかったとお知らせいただく際に、「このときのやりとりも送る」を
              お選びになった場合だけ、そのときのご質問と回答を
              お名前・電話番号・メールアドレスとおぼしき部分を伏せたうえでお預かりし、
              受け答えの改善に用います。お選びにならなければ、評価とご意見の文だけが届きます。
              ご質問・回答・ご意見の文は180日たつと消し、評価（よかった・役に立たなかった）と日付だけを残します。
            </Detail>
            <Detail term="おでかけサポートの記録（自動）">
              お選びになった目的地、徒歩の分数と距離、出発地に「現在地」をお使いになったかどうかを
              お預かりしております。現在地そのもの（緯度・経度）は含まれません。
            </Detail>
            <Detail term="出店者の方のにちよさんへのご相談の記録">
              出店者の方が、出店者向けの画面でにちよさんに使い方などをご相談されたとき、
              ご相談の内容とにちよさんの答えを保存しております。
              案内や画面を分かりやすく改善するために用います。
              自由にお書きいただく文章のため、電話番号やメールアドレスとおぼしき部分は、保存の前に伏せております。
              見ることができるのは運営の管理者だけで、保存から180日たつと削除いたします。
            </Detail>
            <Detail term="お問い合わせいただいた内容">
              お名前、メールアドレス、お問い合わせ内容など、フォームにご入力いただいたものをお預かりいたします。
              お名前とメールアドレスは、対応が終わってから90日、対応が終わらないままの場合も受け付けから365日たつと消します。
              お店などへの通報も同様で、通報者のメールアドレスを同じ期間で消し、通報の自由記述は受け付けから365日たつと消します。
            </Detail>
            <Detail term="アカウントをお作りいただいた場合">
              メールアドレスと、出店者・運営などの役割をお預かりいたします。ログイン状態の保持にも Cookie
              を用いております。出店者アカウントを退会されたときは、そのアカウントでお問い合わせ・通報をされた際のお名前とメールアドレスも消します。
            </Detail>
          </Section>

          <Section id="location" number={2} title="位置情報の取り扱い">
            <Prose>
              地図にご自身の位置を表示すること、目的地までの道のりをお示しすること、
              おでかけサポートで残りの距離を数えることは、すべてお使いの端末の中で完結いたします。
              このとき緯度・経度が端末の外に出ることはございません。
            </Prose>
            <Prose>
              <strong className="font-semibold text-nicchyo-ink">丁目ごとの混み具合を数えるときは</strong>、
              いらっしゃる丁目をお使いの端末の中で求め、「三丁目」「会場の外」といった区分だけを、
              自動で当サービスのサーバーへ送ります。緯度・経度は送りません。
              送るのは、日曜市が開かれる日曜日（中止・休市の日を除きます）の5時から16時のあいだに
              地図を開いているときだけで、10分に多くて1回です。
              この集計は、地図でご案内をお出ししてから始めます。ご案内を閉じられるまでは送りません。
            </Prose>
            <Prose>
              保存するのは10分ごと・丁目ごとの件数だけです。どなたの分かを示す情報は付けず、
              前後にどこにいらしたかをつなげることもいたしません。
              件数は位置情報を許可された端末の分だけで、実際の人数とは異なります。
              10件以上になったものだけを公開することがあり、10件に届かないものは90日たつと削除いたします。
              10件以上のものは、混み具合の移り変わりを知るために保管いたします。
              送りすぎを防ぐための接続元 IP アドレスは、件数とは結び付けず、回数の制限に必要な短い期間だけ用います。
              「5. アクセス解析を止める」でお止めいただくか、ブラウザの設定で位置情報の許可を取り消されると、
              この送信は止まります。
            </Prose>
            <Prose>
              <strong className="font-semibold text-nicchyo-ink">AI にご相談いただいたときは</strong>、
              そのときの緯度・経度を当サービスのサーバーへお送りいたします。近くのお店から順にお探しし、
              お手洗いや休憩場所までの徒歩の分数を数えるために用いるものです。
            </Prose>
            <Prose>
              このとき、<strong className="font-semibold text-nicchyo-ink">緯度・経度そのものが
              OpenAI・Anthropic へ渡ることはございません。</strong>外部へ渡るのは、
              「会場のあたりにいらっしゃる」「会場から離れたところにいらっしゃる」という区分と、
              いちばん近いお手洗い・休憩場所・電停までの<strong className="font-semibold text-nicchyo-ink">
              徒歩の目安（分数とおおよその距離）</strong>です。「お手洗いはどこ」とお尋ねいただいたときに、
              近い順にご案内するために添えているものです。
            </Prose>
            <Prose>
              なお、この徒歩の目安は複数の施設について添えるため、
              おおよその居場所が推し量れる程度の手がかりにはなります。
              緯度・経度そのものをお預かりしたまま保存することはございませんが、
              より粗くすべきかは引き続き検討しております。
            </Prose>
            <Prose>
              取得にはブラウザの許可が必要です。許可をお尋ねする画面は、地図が表示されてからお出しいたします。
              許可をされない場合でも、地図・検索・お店の情報はすべてお使いいただけますし、
              AI へのご相談も位置情報なしで承ります。
            </Prose>
            <Prose>
              許可・不許可の件数は、Google アナリティクスで数えております。
              送るのは許可・不許可の別だけで、緯度・経度は送りませんが、
              ほかのアクセス解析の記録と同じく、Google が発行する識別子とあわせて送られます。
              件数は回線の混み具合などにより、実際より少なく出ることがございます。
              アクセス解析を止めている端末からは、この件数も送りません。
            </Prose>
            <Prose>
              一度許可されたあとで取りやめたいときは、ブラウザの設定（サイトごとの権限）からご変更いただけます。
            </Prose>
          </Section>

          <Section id="microphone" number={3} title="音声入力（マイク）の取り扱い">
            <Prose>
              AI へのご相談は、文字のご入力のほかに、話しかけてご入力いただくこともできます。
              お使いになるにはブラウザからマイクの許可が必要で、
              「話しかける」ボタンを押していただいたときだけ働きます。常時聞き取ることはございません。
            </Prose>
            <Prose>
              音声を文字に変換する処理は、ブラウザに備わっている音声認識のしくみに任せております。
              そのため<strong className="font-semibold text-nicchyo-ink">多くのブラウザ（Chrome・Edge・Safari
              など）では、変換のために音声がブラウザの提供元のサーバーへ送られます。</strong>
              どこへ送られるかはお使いのブラウザによって決まります。
            </Prose>
            <Prose>
              当サービスがお預かりするのは<strong className="font-semibold text-nicchyo-ink">変換されたあとの文字だけ</strong>で、
              音声そのものを受け取ることも、保存することもございません。変換された文字は画面でご確認いただけ、
              送信されたときにはじめて、通常のご相談と同じ扱いになります。
            </Prose>
            <Prose>
              マイクの許可をされない場合や、お使いのブラウザが対応していない場合でも、
              文字のご入力で同じようにご相談いただけます。
            </Prose>
          </Section>

          <Section id="external-services" number={4} title="外部への送信">
            <Prose>
              電気通信事業法の外部送信規律にもとづき、利用者の情報を外部へ送信しているものを記載いたします。
            </Prose>
            <dl className="mt-8 border-t border-line-warm">
              {destinations.map((destination) => (
                <div
                  key={destination.name}
                  className="grid gap-x-8 gap-y-3 border-b border-line-warm py-6 sm:grid-cols-[10.5rem_1fr]"
                >
                  <dt>
                    <span className="block text-[0.95rem] font-semibold text-nicchyo-ink">
                      {destination.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-nicchyo-muted">{destination.service}</span>
                  </dt>
                  <dd className="space-y-2 text-sm leading-[1.85] text-nicchyo-body">
                    <p>{destination.sends}</p>
                    <p className="text-nicchyo-muted">目的：{destination.purpose}</p>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-sm leading-[1.9] text-nicchyo-muted">
              Google・OpenFreeMap／CARTO・OpenAI・Anthropic へ、現在地の緯度・経度をお送りすることはございません。
              当サービスのサーバー（Vercel）へは、AI にご相談いただいたときに緯度・経度を、
              丁目ごとの混み具合を数えるときに丁目の区分だけをお送りします（「2. 位置情報の取り扱い」）。
              地図の背景を配信する事業者には、
              表示している地図の範囲が伝わります。AI への送信は当サービスのサーバーを経由して行っており、
              ご相談の内容は、回答を作成するほか、上の「1. お預かりしている情報」に記したとおり
              どのようなお困りごとが多いかを知るために用います。音声入力をお使いになったときの音声は、
              当サービスではなくブラウザから送られます（上の「音声入力（マイク）の取り扱い」をご覧ください）。
            </p>
          </Section>

          <Section id="analytics-settings" number={5} title="アクセス解析を止める">
            <Prose>
              アクセス解析は既定で有効ですが、いつでもお止めいただけます。下のスイッチでお切り替えください。
            </Prose>
            <div className="mt-7 rounded-2xl border border-nicchyo-soft-green bg-white/70 p-5 sm:p-6">
              <AnalyticsOptOutToggle />
            </div>
            <Prose className="mt-7">
              ブラウザ側でお止めいただくこともできます。Google が配布している{" "}
              <a
                href="https://tools.google.com/dlpage/gaoptout?hl=ja"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#3F7F2E] underline decoration-nicchyo-soft-green decoration-2 underline-offset-4 hover:decoration-nicchyo-primary"
              >
                アナリティクス オプトアウト アドオン
              </a>{" "}
              をお使いになると、当サービス以外のサイトでも Google アナリティクスへの送信が止まります。
            </Prose>
          </Section>

          <Section id="data-purpose" number={6} title="情報の使いみち">
            <ul className="space-y-3 text-[0.95rem] leading-[1.9] text-nicchyo-body">
              {[
                "地図・検索・ご案内を、初めての方に分かりやすく作り直すため",
                "どのご案内をお使いいただいているかを知り、次に作るものを決めるため",
                "日曜市の丁目ごとの混み具合を知り、ご案内や公開に役立てるため",
                "お問い合わせへの回答やご連絡のため",
                "出店者の方へのご連絡や、出店情報の掲載、開催回ごとの近況を公開するため",
                "不正なアクセスや利用規約違反を防ぎ、対応するため",
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <span aria-hidden className="mt-[0.7em] h-1 w-1 flex-none rounded-full bg-nicchyo-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="retention" number={7} title="第三者への提供と保存期間">
            <Prose>
              法令に基づく場合を除き、お客様の個人情報を同意なく第三者へ提供することはございません。
              上の「外部への送信」に挙げた事業者へは、サービスの運営に必要な範囲で業務を委託しており、
              適切に取り扱われるよう監督いたします。
            </Prose>
            <Prose>
              出店者が公開内容を確認して投稿した近況の写真・文章・店名は、開催日から1年間、誰でも閲覧できます。
              出店者が非公開にした投稿は公開を終了します。公開の終了はデータの削除ではなく、出店者用の投稿履歴には残ります。
              この仕組みを始める前の投稿が、自動的に再公開されることはありません。
            </Prose>
            <Prose>
              ご覧になったページの記録は、集計してサービスの改善に用いる目的の範囲で保管し、
              不要になったものは削除いたします。
            </Prose>
          </Section>

          <Section id="privacy-contact" number={8} title="お問い合わせ窓口">
            <Prose>
              個人情報の取り扱いについてのご質問、ご自身の情報の開示・削除のご希望は、
              下記のフォームよりご連絡ください。
            </Prose>
            <Link
              href="/contact"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-nicchyo-ink px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-black"
            >
              お問い合わせフォームへ
            </Link>
          </Section>
        </div>

        <p className="mt-20 border-t border-line-warm pt-6 text-xs text-nicchyo-muted">
          最終更新日：{LAST_UPDATED}
        </p>
      </main>

      <NavigationBar />
    </div>
  );
}

function Section({
  id,
  number,
  title,
  children,
}: {
  id?: string;
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={id ? "scroll-mt-20" : undefined}>
      <h2 className="flex items-baseline gap-3 text-[1.05rem] font-semibold text-nicchyo-ink">
        <span className="text-sm font-bold tabular-nums text-nicchyo-soft-green">{number}</span>
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Prose({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`text-[0.95rem] leading-[1.95] text-nicchyo-body ${className} [&+&]:mt-4`}>{children}</p>
  );
}

function Detail({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 first:mt-0">
      <p className="text-[0.95rem] font-semibold text-nicchyo-ink">{term}</p>
      <p className="mt-1.5 text-[0.95rem] leading-[1.95] text-nicchyo-body">{children}</p>
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-[#F0E7D8] px-1.5 py-0.5 text-[0.8em] text-nicchyo-body">{children}</code>
  );
}
