import Link from "next/link";

const boardRows = [
  "♜♞♝♛♚♝♞♜",
  "♟♟♟♟♟♟♟♟",
  "........",
  "........",
  "........",
  "........",
  "♙♙♙♙♙♙♙♙",
  "♖♘♗♕♔♗♘♖",
];

const features = [
  {
    number: "01",
    title: "أدخل مباراتك بالطريقة الأسهل",
    body: (
      <>
        الصق نص <bdi dir="ltr">PGN</bdi>، أو اسحب ملفًا، أو اختر ملف
        <bdi dir="ltr"> .pgn</bdi> أو <bdi dir="ltr">.txt</bdi> من جهازك.
      </>
    ),
  },
  {
    number: "02",
    title: "راجع المباراة نقلة بنقلة",
    body: "تابع الرقعة وتقييم النقلات وتصنيفات الجودة، مع شرح عربي واضح لما تسمح به الأدلة المتاحة.",
  },
  {
    number: "03",
    title: "شاهد البديل على الرقعة",
    body: "عندما تتوفر بيانات كافية، اعرض خطًا بديلًا وتابع النقلات لفهم الخيار الأفضل.",
  },
];

const steps = [
  {
    number: "01",
    title: "أدخل ملف المباراة",
    body: (
      <>
        الصق <bdi dir="ltr">PGN</bdi> مباشرة أو اختر ملفًا من جهازك. يمكنك
        أيضًا تجربة مباراة الأوبرا المرفقة داخل أداة التحليل.
      </>
    ),
  },
  {
    number: "02",
    title: "تنقّل بين النقلات",
    body: "استعرض المباراة على الرقعة، وانتقل بين النقلات لمعرفة تصنيف كل نقلة والتقييم المتاح لها.",
  },
  {
    number: "03",
    title: "افهم ما حدث",
    body: "اقرأ الشرح العربي، وافتح خط البديل عندما يكون متاحًا. وإذا غاب الدليل، لن نخترع تفسيرًا.",
  },
];

const roadmap = [
  {
    number: "02",
    title: "اللعب",
    body: "مساحة للعب المباريات ومتابعة تجربتك على الرقعة.",
  },
  {
    number: "03",
    title: "التعلّم والتدريب",
    body: "مسارات تدريب تساعدك على تحويل أخطاء المباريات إلى فرص للتعلّم.",
  },
  {
    number: "04",
    title: "المجتمع والبطولات",
    body: "مساحة للاعبين والمدربين والمحتوى والبطولات الشطرنجية.",
  },
];

const principles = [
  {
    title: "الدليل قبل التفسير",
    body: "لا ننسب للنقلة سببًا لا تثبته البيانات. وعندما لا تكفي الأدلة، نوضح حدود التحليل.",
  },
  {
    title: "العربية من البداية",
    body: "مصطلحات مألوفة وشرح عربي مباشر، لا واجهة إنجليزية أُلصقت بها ترجمة.",
  },
  {
    title: "نمو بلا ادعاءات",
    body: "نوضح ما يعمل اليوم وما لا يزال ضمن الرؤية، ونضيف المزايا عندما تصبح جاهزة فعلًا.",
  },
];

const faqs = [
  {
    question: "ما الذي يمكنني استخدامه الآن؟",
    answer:
      "يمكنك إدخال مباراة بصيغة PGN، ومراجعة النقلات على الرقعة، والاطلاع على تصنيفات الجودة والشرح العربي وخط البديل عندما تتوفر بياناته.",
  },
  {
    question: "ما صيغ الملفات المدعومة؟",
    answer:
      "يمكنك لصق نص PGN أو اختيار ملف بامتداد .pgn أو .txt، أو سحب الملف إلى منطقة الاستيراد. الحد الأقصى لحجم الملف هو 1 ميجابايت.",
  },
  {
    question: "كيف يتعامل Outplay مع المواقف التي لا يتوفر لها تقييم؟",
    answer:
      "يستخدم الإصدار الحالي خدمة Lichess Cloud Eval للحصول على تقييمات المواقف. قد لا تتوفر بعض المواقف في مصدر التقييم؛ عندها نوضح أن النقلة لم تُحلل بدل اختراع تصنيف أو تفسير.",
  },
  {
    question: "هل يستخدم Outplay نموذجًا لغويًا لتفسير الأخطاء؟",
    answer:
      "لا يوجد نموذج لغوي في مسار التحليل والاستدلال. يعتمد الشرح على تقييمات المحرك وقواعد شطرنج وأدلة متحققة، ويُفضّل الامتناع عن التفسير على اختلاق سبب غير مثبت.",
  },
  {
    question: "هل اللعب والتدريب والبطولات متاحة؟",
    answer:
      "ليس بعد. اللعب عبر الإنترنت، والتدريب، والمجتمع، والمدربون، والبطولات جزء من رؤية Outplay المستقبلية، وليست خدمات نعلن عن توفرها الآن.",
  },
  {
    question: "هل تُرسل مباراتي إلى خادم؟",
    answer:
      "في مسار الاستيراد الحالي تتم معالجة المباراة في المتصفح، وتوضح الواجهة أن ملف PGN لا يُرسل إلى خادم التحليل.",
  },
];

function RookMark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        d="M7 4h5v5h4V4h5v5h4V4h5v10l-4 4v7l3 3H3l3-3v-7l-4-4V4h5Z"
        fill="currentColor"
      />
      <path d="M10 20h12M9 25h14" stroke="#FAF7F2" strokeWidth="1.5" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M19 12H5m7 7-7-7 7-7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Brand() {
  return (
    <Link className="landing-brand" href="/" aria-label="Outplay — الصفحة الرئيسية">
      <span className="landing-brand-mark">
        <RookMark />
      </span>
      <span className="landing-brand-copy" dir="ltr">
        <strong>Outplay</strong>
        <span>WHERE CHESS LIVES</span>
      </span>
    </Link>
  );
}

function BoardPreview() {
  return (
    <div className="landing-showcase">
      <div className="landing-showcase-top" dir="ltr">
        <span className="showcase-kicker">OUTPLAY / THE CHESS SPACE</span>
        <span className="showcase-index">01 — 04</span>
      </div>

      <div className="landing-board-wrap" dir="ltr">
        <div
          className="landing-board"
          role="img"
          aria-label="رقعة شطرنج توضيحية في وضع البداية"
          dir="ltr"
        >
          {boardRows.map((row, rowIndex) =>
            row.split("").map((piece, columnIndex) => (
              <span
                className={`landing-square ${(rowIndex + columnIndex) % 2 === 0 ? "is-light" : "is-dark"}`}
                key={`${rowIndex}-${columnIndex}`}
              >
                {piece !== "." && (
                  <span
                    className={`landing-piece ${rowIndex < 2 ? "is-black" : "is-white"}`}
                  >
                    {piece}
                  </span>
                )}
              </span>
            )),
          )}
        </div>
        <span className="board-coordinate board-coordinate-top" aria-hidden="true">
          A B C D E F G H
        </span>
        <span className="board-coordinate board-coordinate-side" aria-hidden="true">
          8<br />7<br />6<br />5<br />4<br />3<br />2<br />1
        </span>
      </div>

      <div className="landing-showcase-bottom">
        <div className="showcase-proof">
          <span className="showcase-proof-mark" aria-hidden="true">
            <RookMark />
          </span>
          <span>
            <small>فلسفة Outplay</small>
            <strong>افهم الموقف. لا تحفظ الرقم فقط.</strong>
          </span>
        </div>
        <span className="showcase-tag" dir="ltr">ARABIC FIRST</span>
      </div>
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="landing-section-heading">
      <span className="landing-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

export default function Home() {
  return (
    <main className="landing-page" dir="rtl">
      <a className="landing-skip-link" href="#top">تخطَّ إلى المحتوى</a>
      <header className="landing-header">
        <div className="landing-container landing-header-inner">
          <Brand />

          <nav className="landing-desktop-nav" aria-label="التنقل الرئيسي">
            <a href="#product">المنتج</a>
            <a href="#how-it-works">كيف يعمل</a>
            <a href="#vision">الرؤية</a>
            <a href="#faq">الأسئلة الشائعة</a>
          </nav>

          <div className="landing-header-actions">
            <Link className="landing-header-cta" href="/import">
              حلّل مباراتك
              <ArrowIcon />
            </Link>

            <details className="landing-mobile-menu">
              <summary aria-label="فتح قائمة التنقل">
                <span />
                <span />
              </summary>
              <nav className="landing-mobile-panel" aria-label="التنقل">
                <a href="#product">المنتج</a>
                <a href="#how-it-works">كيف يعمل</a>
                <a href="#vision">الرؤية</a>
                <a href="#faq">الأسئلة الشائعة</a>
                <Link href="/import">ابدأ تحليل مباراة</Link>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <section className="landing-hero" id="top">
        <div className="landing-container landing-hero-grid">
          <div className="landing-hero-copy">
            <div className="landing-hero-kicker">
              <span className="landing-kicker-dot" />
              <span>مساحة عربية لكل مراحل الشطرنج</span>
              <span className="landing-kicker-divider" />
              <span dir="ltr">Where Chess Lives.</span>
            </div>

            <h1>
              كل نقلة تستحق
              <span>أن تفهمها.</span>
            </h1>

            <p className="landing-hero-description">
              Outplay مساحة عربية نبنيها لترافق رحلتك في الشطرنج. نبدأ اليوم
              بتحليل المباريات وفهم النقلات، ونتوسع خطوة بخطوة نحو اللعب
              والتعلّم والمجتمع.
            </p>

            <div className="landing-hero-actions">
              <Link className="landing-button landing-button-primary" href="/import">
                ابدأ بتحليل مباراة
                <ArrowIcon />
              </Link>
              <a className="landing-button landing-button-secondary" href="#vision">
                اكتشف الرؤية
              </a>
            </div>

            <div className="landing-hero-notes">
              <span>عربي أولًا</span>
              <span>تحليل قائم على الدليل</span>
              <span>بلا تفسيرات مختلقة</span>
            </div>
          </div>

          <div className="landing-hero-art">
            <div className="landing-art-orbit landing-art-orbit-one" aria-hidden="true" />
            <div className="landing-art-orbit landing-art-orbit-two" aria-hidden="true" />
            <BoardPreview />
            <div className="landing-art-note">
              <span className="art-note-line" />
              <span>
                <small>نقطة البداية</small>
                <strong>مباراتك — ثم فهم أعمق.</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="landing-hero-index landing-container" dir="ltr">
          <span>OUTPLAY</span>
          <span>01 / A BETTER WAY TO LEARN THE GAME</span>
        </div>
      </section>

      <section className="landing-section landing-product" id="product">
        <div className="landing-container">
          <SectionHeading
            eyebrow="متاح الآن"
            title="ابدأ من مباراتك."
            description="أدوات عملية لمراجعة ما لعبته، ومعرفة ما حدث على الرقعة — مع توضيح حدود التقييم عندما لا تتوفر بيانات كافية."
          />

          <div className="landing-feature-grid">
            {features.map((feature) => (
              <article className="landing-feature-card" key={feature.number}>
                <span className="landing-card-number" dir="ltr">{feature.number}</span>
                <div>
                  <h3>{feature.title}</h3>
                  <p>{feature.body}</p>
                </div>
                <span className="landing-card-rule" aria-hidden="true" />
              </article>
            ))}
          </div>

          <div className="landing-truth-note">
            <span className="truth-note-mark" aria-hidden="true">i</span>
            <p>
              تقييم المواقف يعتمد حاليًا على <bdi dir="ltr">Lichess Cloud Eval</bdi>.
              بعض المواقف قد لا يتوفر لها تقييم؛ في هذه الحالة نوضح ذلك بدل
              اختراع تحليل غير مدعوم.
            </p>
          </div>
        </div>
      </section>

      <section className="landing-section landing-how" id="how-it-works">
        <div className="landing-container">
          <SectionHeading
            eyebrow="كيف يعمل"
            title="من ملف المباراة إلى فهم النقلات."
            description="خطوات مباشرة، من غير إعداد معقد أو وعود مبالغ فيها."
          />

          <div className="landing-steps">
            {steps.map((step) => (
              <article className="landing-step" key={step.number}>
                <span className="landing-step-number" dir="ltr">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>

          <div className="landing-how-cta">
            <Link className="landing-text-link" href="/import">
              جرّب تحليل مباراة الآن
              <ArrowIcon />
            </Link>
          </div>
        </div>
      </section>

      <section className="landing-section landing-vision" id="vision">
        <div className="landing-container">
          <div className="landing-vision-heading">
            <div>
              <span className="landing-eyebrow">الرؤية الأوسع</span>
              <h2>الشطرنج أكبر من التحليل.</h2>
            </div>
            <p>
              التحليل هو البداية، وليس حدود Outplay. نعمل على بناء مساحة تجمع
              جوانب أكثر من حياة اللاعب الشطرنجي — على مراحل، وبلا ادعاء أن
              القادم أصبح متاحًا بالفعل.
            </p>
          </div>

          <div className="landing-roadmap-grid">
            {roadmap.map((item) => (
              <article className="landing-roadmap-card" key={item.title}>
                <div className="roadmap-card-top">
                  <span dir="ltr">{item.number}</span>
                  <span className="roadmap-status">ضمن الرؤية</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>

          <p className="landing-roadmap-footnote">
            اللعب، والتدريب، والمدربون، والمجتمع، والبطولات والمحتوى: اتجاهات
            مستقبلية وليست مزايا متاحة حاليًا.
          </p>
        </div>
      </section>

      <section className="landing-section landing-principles">
        <div className="landing-container">
          <SectionHeading
            eyebrow="ما نؤمن به"
            title="منصة تكسب ثقتك بالدليل."
            description="طريقة بناء المنتج لا تقل أهمية عن الميزات التي يقدمها."
          />

          <div className="landing-principles-grid">
            {principles.map((item, index) => (
              <article className="landing-principle" key={item.title}>
                <span dir="ltr">0{index + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-faq" id="faq">
        <div className="landing-container landing-faq-grid">
          <SectionHeading
            eyebrow="الأسئلة الشائعة"
            title="واضح من البداية."
            description="إجابات مباشرة عن المتاح اليوم، ومصدر التقييم، وحدود المنتج الحالية."
          />

          <div className="landing-faq-list">
            {faqs.map((faq, index) => (
              <details className="landing-faq-item" key={faq.question} open={index === 0}>
                <summary>
                  <span>{faq.question}</span>
                  <span className="landing-faq-toggle" aria-hidden="true" />
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-final-cta">
        <div className="landing-container landing-final-cta-inner">
          <div>
            <span className="landing-eyebrow">ابدأ من هنا</span>
            <h2>مباراتك القادمة فرصة لتفهم أكثر.</h2>
            <p>أدخل مباراة بصيغة PGN وابدأ مراجعتها بالعربية.</p>
          </div>
          <Link className="landing-button landing-button-light" href="/import">
            حلّل مباراتك
            <ArrowIcon />
          </Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div className="landing-footer-brand">
            <Brand />
            <p>مساحة شطرنج عربية — تبدأ من فهم كل نقلة.</p>
          </div>

          <nav className="landing-footer-links" aria-label="روابط أسفل الصفحة">
            <a href="#product">المنتج</a>
            <a href="#vision">الرؤية</a>
            <a href="#faq">الأسئلة الشائعة</a>
            <Link href="/import">تحليل مباراة</Link>
          </nav>

          <div className="landing-footer-bottom">
            <span dir="ltr">© Outplay</span>
            <a href="#top">العودة إلى الأعلى ↑</a>
            <span dir="ltr">Where Chess Lives.</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
