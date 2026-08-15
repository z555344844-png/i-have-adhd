<div dir="rtl">

# خارطة مشروع متجر «هدَب» (HADAB) — وثيقة الخطّة

> **الحالة:** مسوّدة للمراجعة والاعتماد — لم يُكتب أي كود منتج بعد.
> **آخر تحديث:** أغسطس 2026
> **الملف المرافق:** [`ROADMAP.md`](./ROADMAP.md) — المراحل والمهام التفصيلية.

---

## 0. ملاحظة عن المستودع الحالي

المستودع الحالي (`i-have-adhd`) يحتوي مشروع إضافات/مهارات لا علاقة له بمتجر هدَب. هذان الملفّان أُضيفا في الجذر كما طُلب، لكن **التوصية:** إنشاء مستودع مستقل باسم `hadab-store` قبل بدء المرحلة 0، ونقل هذين الملفّين إليه. سأفعل ذلك عند إشارتك.

---

## 1. الأسئلة التوضيحية (5)

| # | السؤال | لماذا حاسم | الافتراض المعتمد إن لم تُجب |
|---|--------|-----------|---------------------------|
| 1 | هل نبني متجراً مخصّصاً بالكامل (تحكّم كامل بالتصميم وآليات الإصدارات) أم نقبل منصّة مُدارة (سلّة/زد/شوبيفاي) مقابل سرعة إطلاق أعلى؟ | يغيّر المكدّس كلّه والتقدير الزمني والتكلفة التشغيلية | **مخصّص:** Next.js + Medusa v2 |
| 2 | ما بوابة الدفع المفضّلة، وهل لديك سجل تجاري + حساب بنكي سعودي جاهز للتفعيل؟ | تفعيل بوابات مدى يحتاج أسابيع أحياناً — قد يصبح المسار الحرج | **Moyasar** كبوابة أساسية + **تابي وتمارا** مباشرة |
| 3 | ما ميزانية الاستضافة الشهرية المقبولة؟ (~150 ر.س. مقابل ~700 ر.س. فرق جوهري) | يحدّد Vercel + خدمة مُدارة مقابل خادم واحد على Hetzner | **~400–600 ر.س./شهر** في السنة الأولى |
| 4 | هل الإنجليزية مطلوبة عند الإطلاق أم لاحقاً؟ | يضاعف عمل المحتوى ويغيّر بنية المسارات | **عربي فقط عند الإطلاق**، والبنية جاهزة للإنجليزية (`/[locale]/`) |
| 5 | من يدير المتجر يومياً؟ وهل الشحن ذاتي أم عبر شريك (سمسا/أرامكس/طرود)؟ | يحدّد عمق لوحة الإدارة وتكامل الشحن | **شخص واحد غير تقني** + شريك شحن واحد بتكامل يدوي في MVP |

**كل ما يلي مبني على هذه الافتراضات — صحّح أيّاً منها وسأعدّل الخطة قبل بدء التنفيذ.**

---

## 2. الرؤية والنطاق

### 2.1 الرؤية

متجر يشبه المنتج نفسه: **هادئ، دقيق، سريع.** المتجر ليس كتالوجاً — هو امتداد للعلامة. كل قرار تقني يخدم ثلاثة أشياء: أن تُحمّل الصفحة فوراً على جوّال بشبكة متوسطة، أن يُقرأ النص العربي بشكل طبيعي لا مترجم، وأن يُنهي العميل الشراء بمدى أو Apple Pay في أقل من دقيقة.

### 2.2 مبادئ توجيهية

1. **العربية هي اللغة الأصلية** لا الترجمة. الأرقام والتواريخ والعملة بصيغة سعودية طبيعية.
2. **الصورة هي المنتج.** ميزانية الأداء تُبنى حول الصور أولاً.
3. **المينيمال ليس فراغاً** — هو تسلسل بصري صارم ومساحة بيضاء مقصودة.
4. **لا ميزة قبل حاجة حقيقية.** كل بند خارج MVP يجب أن يُبرّر نفسه ببيانات بعد الإطلاق.

### 2.3 نطاق نسخة الإطلاق (MVP)

| المجال | مشمول في MVP |
|--------|--------------|
| الكتالوج | صفحة رئيسية، قائمة منتجات، فلترة بسيطة (فئة/مقاس/لون/سعر)، ترتيب، صفحة منتج كاملة بمعرض صور ومتغيّرات ودليل مقاسات |
| السلة | سلة جانبية (drawer)، تعديل كميات، حجز مخزون مؤقّت، صفحة سلة كاملة |
| الدفع | خطوة واحدة/خطوتين، مدى + Apple Pay + بطاقات + تابي + تمارا، عناوين سعودية، الدفع كضيف |
| الحساب | تسجيل بالبريد أو OTP جوال، سجل الطلبات، تتبّع الشحنة، دفتر عناوين |
| الإصدارات | كبسولات (collections)، إصدار محدود بعدّاد، **طلب مسبق** بدفعة كاملة وتاريخ شحن معلن |
| الإدارة | منتجات ومتغيّرات ومخزون، طلبات وحالاتها، أكواد خصم، صفحات محتوى، رفع صور |
| المحتوى | لوك بوك، صفحة قصة العلامة، سياسات (استبدال/شحن/خصوصية)، أسئلة شائعة |
| النشرة | اشتراك مزدوج التأكيد، رسالة ترحيب، إشعار «توفّر مجدداً» |
| الأساسيات | SEO، خريطة موقع، بيانات منظّمة، تحليلات، a11y، ZATCA فاتورة مبسّطة |

### 2.4 مؤجَّل صراحةً بعد الإطلاق

| البند | لماذا يُؤجَّل | متى نعيد النظر |
|-------|--------------|----------------|
| اللغة الإنجليزية | يضاعف المحتوى دون طلب مثبت | عند وصول >15% زيارات أجنبية |
| بحث متقدّم (Meilisearch) | بحث Postgres يكفي دون 500 منتج | عند تجاوز 300 SKU |
| قوائم الأمنيات والمقارنة | تعقيد مقابل أثر منخفض | بعد 3 أشهر بيانات |
| برنامج ولاء / نقاط | يحتاج قاعدة عملاء أولاً | بعد 1000 طلب |
| تطبيق جوال | PWA يكفي | السنة الثانية |
| متعدد العملات/الشحن الدولي | تعقيد ضريبي وجمركي | بعد استقرار السوق المحلي |
| هدايا وبطاقات هدايا | ليست في نموذج العمل الحالي | موسم رمضان/الأعياد القادم |
| مراجعات المنتجات (UGC) | يحتاج إشرافاً بشرياً | المرحلة 7 |

---

## 3. المكدّس التقني الموصى به

> بحثتُ في خيارات السوق السعودي الحالية (أغسطس 2026) قبل التوصية — المصادر في نهاية الملف.

| الطبقة | التوصية | لماذا | البديل الواحد |
|--------|---------|-------|---------------|
| الواجهة | **Next.js 15 (App Router) + TypeScript** | RSC يقلّل جافاسكربت العميل جذرياً، ISR للكتالوج، أفضل دعم SEO، `next/image` يحلّ أثقل مشكلة لدينا | Remix / Astro + جزر تفاعلية |
| التنسيق | **Tailwind CSS v4** مع رموز تصميم للعلامة | خصائص منطقية (`ms-`/`me-`) تجعل RTL شبه مجاني، حجم CSS نهائي صغير | CSS Modules + Vanilla Extract |
| مكوّنات | **Radix UI Primitives** + مكوّناتنا فوقها | a11y مبنيّة داخلياً (تركيز، ARIA، لوحة مفاتيح) بلا تصميم مفروض | Headless UI |
| التجارة | **Medusa v2 (self-hosted)** | مفتوح المصدر، وحدات قابلة للتوسعة تجعل «الطلب المسبق» و«الإصدار المحدود» منطقاً من الدرجة الأولى لا التفافاً، وتكامل بوابات سعودية مخصّصة ممكن | Shopify + Hydrogen (أسرع لكن قيود على الدفع المخصّص) أو **سلّة/زد** (الأسرع والأكثر توافقاً مع ZATCA، مقابل حرية تصميم أقل) |
| قاعدة البيانات | **PostgreSQL 16** (Neon أو RDS في `me-central-1`) | معاملات ACID ضرورية لتزامن المخزون، بحث نصّي مدمج، الخيار الافتراضي لـ Medusa | MySQL/PlanetScale |
| ذاكرة/طوابير | **Redis** (Upstash أو مُدار) | جلسات، حجز مخزون مؤقّت، طوابير المهام في Medusa | Postgres + pg-boss |
| الدفع | **Moyasar** أساسية + **تابي** + **تمارا** | Moyasar أدنى عمولة مدى (1.95% + 1 ر.س. مقابل 2.50% لدى Tap) وتسوية T+1 وتركيز سعودي كامل | **Tap Payments** — أفضل واجهات برمجية وتوسّع خليجي، بتكلفة أعلى؛ أو HyperPay للمؤسسات |
| الصور/الوسائط | **Cloudflare R2** + `next/image` بمحوّل مخصّص | لا رسوم خروج (egress)، AVIF/WebP تلقائي، تكلفة متوقّعة | Cloudinary (أسهل، أغلى مع النمو) |
| البحث | **Postgres FTS + pg_trgm** في MVP | لا خدمة إضافية دون 300 منتج، عربي مقبول مع تطبيع النص | Meilisearch (عند التوسّع — دعم عربي جيد) |
| الاستضافة | **Vercel** للواجهة + **Railway/Hetzner** للخلفية | Edge لكل مدن السعودية، نشر آلي من Git، معاينات لكل PR | AWS بالكامل (`me-central-1` بالرياض — أفضل لسيادة البيانات) |
| CDN | **Vercel Edge + Cloudflare** للوسائط | تخزين مؤقّت على الحافة قرب المستخدم | Cloudflare بالكامل |
| البريد | **Resend + React Email** | قوالب بمكوّنات React، تسليم موثوق، RTL في البريد مضبوط يدوياً | Postmark |
| التحليلات | **Vercel Analytics** + **GA4** + **Meta/TikTok CAPI** خادمياً | Core Web Vitals حقيقية من الميدان، تتبّع تحويلات يقاوم حجب المتصفح | PostHog (self-hosted) |
| الفوترة | **مزوّد ZATCA معتمد** (مثل Wafeq أو Qoyod عبر API) | المرحلة الثانية تتطلب UUID وختماً تشفيرياً وQR وإبلاغاً خلال 24 ساعة — لا تُبنى داخلياً | تكامل Fatoora مباشر (جهد كبير) |
| الاختبار | **Vitest** (وحدات) + **Playwright** (E2E) | سريع، دعم TS أصيل، Playwright يغطّي مسار الشراء كاملاً | Jest + Cypress |
| CI | **GitHub Actions** | مجاني للمستودعات الخاصة بحدود كافية، تكامل مباشر | — |

### 3.1 لماذا Medusa وليس Shopify — بصراحة

| المعيار | Medusa v2 | Shopify/Hydrogen | سلّة/زد |
|---------|-----------|------------------|---------|
| حرية التصميم | كاملة | كاملة (headless) | محدودة بالقوالب |
| منطق «طلب مسبق» و«إصدار محدود» | مخصّص بالكامل | التفاف عبر التطبيقات | محدود |
| مدى/تابي/تمارا | تكامل مخصّص (عمل إضافي) | عبر بوابات طرف ثالث | **مدمج أصلاً** |
| ZATCA | تكامل خارجي | تكامل خارجي | **مدمج أصلاً** |
| العبء التشغيلي | عالٍ (أنت المسؤول) | منخفض | الأدنى |
| التكلفة الشهرية | استضافة فقط | 29$+ ونسبة معاملات | اشتراك |
| زمن الإطلاق | 6–8 أسابيع | 4–5 أسابيع | 1–2 أسبوع |

**الحكم:** بما أن الإصدارات المحدودة والطلب المسبق جوهر نموذج عملك لا إضافة، والتصميم المخصّص جزء من الهوية — **Medusa يستحق الأسابيع الإضافية.** لكن إن كانت السرعة أهم من التحكّم في هذه اللحظة، **سلّة** خيار عقلاني تماماً ولن أجادل فيه.

---

## 4. معمارية النظام

</div>

```
                        ┌─────────────────────────┐
                        │       المستخدم           │
                        │   (جوّال أولاً · عربي)    │
                        └────────────┬────────────┘
                                     │ HTTPS
                        ┌────────────▼────────────┐
                        │   Vercel Edge Network    │
                        │   (CDN · تخزين · حافة)   │
                        └────────────┬────────────┘
                                     │
              ┌──────────────────────▼───────────────────────┐
              │        Next.js 15 — App Router (TS)          │
              │  ┌────────────┬───────────────┬───────────┐  │
              │  │ RSC صفحات  │ Route Handlers│ Server    │  │
              │  │ (كتالوج)   │ (webhooks)    │ Actions   │  │
              │  └────────────┴───────────────┴───────────┘  │
              │  ISR للكتالوج · SSR للسلة والدفع · a11y/RTL  │
              └───┬──────────────┬──────────────┬────────────┘
                  │              │              │
      ┌───────────▼──┐  ┌────────▼───────┐  ┌───▼──────────────┐
      │ Cloudflare R2│  │  Medusa v2 API │  │  Resend (بريد)   │
      │ صور ووسائط   │  │  (Node · TS)   │  │  نشرة · إشعارات  │
      │ AVIF/WebP    │  └────┬──────┬────┘  └──────────────────┘
      └──────────────┘       │      │
                             │      └────────────┐
                  ┌──────────▼─────┐   ┌─────────▼──────────┐
                  │  PostgreSQL 16 │   │      Redis         │
                  │  منتجات·طلبات   │   │ جلسات·حجز مخزون    │
                  │  عملاء·مخزون    │   │ طوابير·تخزين مؤقّت  │
                  │  بحث FTS       │   └────────────────────┘
                  └────────────────┘
                             │
        ┌────────────────────┼────────────────────┬──────────────┐
        │                    │                    │              │
┌───────▼──────┐  ┌──────────▼────────┐  ┌────────▼──────┐  ┌────▼─────────┐
│   Moyasar    │  │  تابي  ·  تمارا    │  │ مزوّد ZATCA   │  │ شريك الشحن   │
│ مدى·ApplePay │  │   تقسيط (BNPL)     │  │ فاتورة مبسّطة │  │ سمسا/أرامكس  │
│  ·بطاقات     │  │                    │  │ QR + ختم     │  │ (يدوي→API)   │
└──────────────┘  └────────────────────┘  └───────────────┘  └──────────────┘
        │                    │                    │
        └────── webhooks ────┴──── webhooks ──────┘
                             ▼
                   Next.js Route Handlers
                   (تحقّق توقيع → تحديث الطلب)
```

<div dir="rtl">

### 4.1 كيف تتكامل الطبقات

1. **قراءة الكتالوج:** الصفحات تُولَّد ثابتاً (ISR، إعادة تحقّق كل 60 ثانية) وتُخزَّن على الحافة. الزائر يستلم HTML جاهزاً بلا انتظار قاعدة بيانات — هذا مصدر معظم مكسب الأداء.
2. **السعر والمخزون الحيّان:** يُجلبان بطلب صغير منفصل على العميل، فلا تُبطِل تغيّرات المخزون كامل تخزين الصفحة.
3. **السلة:** معرّف سلة في كوكي HttpOnly، والحالة الحقيقية في Medusa. Server Actions تنفّذ التعديلات فلا نكشف مفاتيح API للعميل.
4. **الدفع:** المتجر ينشئ «جلسة دفع» لدى Medusa → يعيد التوجيه أو يفتح نافذة البوابة → **الويب هوك هو مصدر الحقيقة** لتأكيد الطلب، لا عودة المتصفح (المستخدم قد يغلقها).
5. **المخزون:** يُحجز عند إنشاء الطلب لا عند الإضافة للسلة، بحجز مؤقّت (15 دقيقة) في Redis أثناء الدفع، وخصم نهائي داخل معاملة Postgres عند التأكيد.
6. **الصور:** تُرفع لـ R2 → تُشتقّ مقاسات متعدّدة → تُقدَّم عبر `next/image` بـ AVIF ثم WebP ثم JPEG، مع `blur placeholder` مولّد مسبقاً.
7. **الفوترة:** عند تأكيد الطلب يُطلق حدث → مهمة في الطابور تنشئ الفاتورة المبسّطة لدى مزوّد ZATCA → تُرفق بالطلب وتُرسل بالبريد. الفشل يُعاد المحاولة ولا يُسقط الطلب أبداً.

---

## 5. نموذج البيانات

### 5.1 المنتجات والمتغيّرات

</div>

```
product                      product_variant              product_option
├─ id                        ├─ id                        ├─ id
├─ handle (فريد, slug)       ├─ product_id  ──────────┐   ├─ product_id
├─ title_ar / title_en       ├─ sku (فريد)            │   ├─ name (مقاس|لون)
├─ description_ar / _en      ├─ barcode               │   └─ position
├─ story_ar  (نص العلامة)    ├─ price_halalas (int)   │
├─ care_instructions_ar      ├─ compare_at_halalas    │   variant_option_value
├─ material_ar               ├─ weight_grams          │   ├─ variant_id
├─ status (مسودة|منشور|      ├─ inventory_item_id     │   ├─ option_id
│          مؤرشف)            ├─ allow_backorder       │   └─ value (M | رملي)
├─ collection_id  ───────┐   ├─ manage_inventory      │
├─ type (قميص|عباءة|...) │   └─ position              │
├─ tags[]                │                            │
├─ seo_title_ar          │   product_image ───────────┘
├─ seo_description_ar    │   ├─ url, alt_ar
├─ published_at          │   ├─ width, height, blurhash
└─ created/updated_at    │   ├─ variant_id (اختياري)
                         │   └─ position
                         │
                    collection (كبسولة)
                    ├─ id, handle
                    ├─ title_ar, story_ar
                    ├─ hero_image, lookbook_id
                    ├─ drop_type (دائم|محدود|طلب_مسبق)
                    ├─ drop_starts_at / drop_ends_at
                    ├─ total_units (للمحدود)
                    └─ preorder_ships_at
```

<div dir="rtl">

### 5.2 المخزون

| الجدول | الحقول الأساسية | ملاحظة |
|--------|-----------------|--------|
| `inventory_item` | `id`, `sku`, `requires_shipping` | كيان المخزون المنفصل عن المتغيّر |
| `inventory_level` | `inventory_item_id`, `location_id`, `stocked_quantity`, `reserved_quantity`, `incoming_quantity` | **المتاح = المخزون − المحجوز** |
| `reservation` | `id`, `inventory_item_id`, `quantity`, `order_id`/`cart_id`, `expires_at` | حجز مؤقّت أثناء الدفع |
| `stock_location` | `id`, `name`, `address` | مستودع واحد في MVP |
| `restock_subscription` | `id`, `variant_id`, `email`, `notified_at` | «أشعرني عند التوفّر» |

> **قاعدة حاسمة:** كل تعديل مخزون يمرّ بـ `SELECT … FOR UPDATE` داخل معاملة. لا استثناء. هذا ما يمنع بيع القطعة الأخيرة مرّتين في لحظة إطلاق كبسولة.

### 5.3 الطلبات والدفع

</div>

```
order                          order_line_item            payment
├─ id                          ├─ id                      ├─ id
├─ display_id (#1024)          ├─ order_id                ├─ order_id
├─ customer_id                 ├─ variant_id              ├─ provider (moyasar|
├─ email, phone                ├─ title_snapshot          │   tabby|tamara)
├─ status (معلّق|مؤكّد|         ├─ sku_snapshot            ├─ provider_payment_id
│  قيد_التجهيز|مشحون|          ├─ unit_price_halalas      ├─ method (mada|applepay|
│  مكتمل|ملغى|مرتجع)           ├─ quantity                │   visa|installment)
├─ payment_status              ├─ is_preorder             ├─ amount_halalas
├─ fulfillment_status          └─ expected_ship_date      ├─ status (مبدئي|مُصرّح|
├─ subtotal_halalas                                       │  مُحصّل|فاشل|مسترد)
├─ shipping_halalas            shipping_address           ├─ raw_response (jsonb)
├─ discount_halalas            ├─ order_id                └─ captured_at
├─ vat_halalas (15%)           ├─ recipient_name
├─ total_halalas               ├─ phone (+9665…)          refund
├─ currency (SAR)              ├─ region (منطقة)          ├─ payment_id
├─ zatca_invoice_id            ├─ city, district          ├─ amount_halalas
├─ zatca_qr, zatca_uuid        ├─ street, building        ├─ reason
├─ tracking_number             ├─ postal_code             └─ status
├─ carrier                     ├─ additional_number
└─ placed_at                   └─ national_address (اختياري)
```

<div dir="rtl">

> **قرار:** كل المبالغ **بالهللات كأعداد صحيحة** (`int`) لا كسور عشرية — لا أخطاء تقريب أبداً. و`_snapshot` في بنود الطلب تحفظ الاسم والسعر وقت الشراء فلا يتغيّر تاريخ الطلب إذا عُدّل المنتج لاحقاً.

### 5.4 العملاء

| الجدول | الحقول |
|--------|--------|
| `customer` | `id`, `email` (فريد), `phone`, `first_name`, `last_name`, `has_account`, `accepts_marketing`, `created_at` |
| `customer_address` | `id`, `customer_id`, `label` (المنزل/العمل), كل حقول العنوان، `is_default` |
| `customer_session` | `id`, `customer_id`, `token_hash`, `user_agent`, `ip_hash`, `expires_at` |
| `otp_challenge` | `id`, `phone`, `code_hash`, `attempts`, `expires_at` | لتسجيل الدخول بالجوال |

### 5.5 الكبسولات والإصدارات والطلب المسبق

| الجدول | الحقول | الغرض |
|--------|--------|-------|
| `drop` | `id`, `collection_id`, `type` (محدود/طلب_مسبق), `starts_at`, `ends_at`, `total_units`, `sold_units`, `per_customer_limit` | يحكم توقيت الإطلاق والندرة |
| `preorder_config` | `id`, `variant_id`, `ships_at`, `max_quantity`, `charge_policy` (كامل/جزئي), `terms_ar` | شروط الطلب المسبق المعلنة |
| `drop_waitlist` | `id`, `drop_id`, `email`/`phone`, `position`, `notified_at` | قائمة انتظار قبل الإطلاق |

> **قرار:** الطلب المسبق يُحصّل **المبلغ كاملاً** عند الشراء (أبسط محاسبياً وأوضح للعميل)، مع عرض تاريخ الشحن المتوقّع بشكل صريح في صفحة المنتج والسلة والدفع وبريد التأكيد — أربع نقاط، لأن اللبس هنا يولّد استرداداً.

### 5.6 النشرة والمحتوى

| الجدول | الحقول |
|--------|--------|
| `newsletter_subscriber` | `id`, `email`, `status` (بانتظار_التأكيد/مؤكّد/ملغى), `confirm_token`, `source`, `confirmed_at`, `unsubscribed_at` |
| `content_page` | `id`, `handle`, `title_ar`, `body_ar` (MDX/portable), `seo_*`, `published_at` |
| `lookbook` | `id`, `collection_id`, `title_ar`, `cover_image`, `published_at` |
| `lookbook_slide` | `id`, `lookbook_id`, `image_url`, `caption_ar`, `hotspots` (jsonb → variant_id + إحداثيات), `position` |

> `hotspots` تسمح بالنقر على قطعة داخل صورة اللوك بوك للانتقال لصفحة المنتج — ميزة صغيرة بأثر تحويلي عالٍ في متاجر الأزياء.

---

## 6. هيكل المجلدات المقترح

</div>

```
hadab-store/
├─ apps/
│  ├─ storefront/                  # Next.js 15
│  │  ├─ src/
│  │  │  ├─ app/
│  │  │  │  ├─ [locale]/           # ar (افتراضي) · en لاحقاً
│  │  │  │  │  ├─ layout.tsx       # dir="rtl" · lang="ar" · الخطوط
│  │  │  │  │  ├─ page.tsx         # الرئيسية
│  │  │  │  │  ├─ (shop)/
│  │  │  │  │  │  ├─ products/[handle]/
│  │  │  │  │  │  ├─ collections/[handle]/
│  │  │  │  │  │  ├─ drops/[handle]/
│  │  │  │  │  │  └─ search/
│  │  │  │  │  ├─ (checkout)/
│  │  │  │  │  │  ├─ cart/
│  │  │  │  │  │  ├─ checkout/
│  │  │  │  │  │  └─ order/[id]/
│  │  │  │  │  ├─ (account)/
│  │  │  │  │  ├─ (content)/       # القصة · اللوك بوك · السياسات
│  │  │  │  │  └─ not-found.tsx
│  │  │  │  ├─ api/
│  │  │  │  │  └─ webhooks/        # moyasar · tabby · tamara · zatca
│  │  │  │  ├─ sitemap.ts
│  │  │  │  ├─ robots.ts
│  │  │  │  └─ opengraph-image.tsx
│  │  │  ├─ components/
│  │  │  │  ├─ ui/                 # Button · Input · Dialog · Select
│  │  │  │  ├─ product/            # Gallery · VariantPicker · SizeGuide
│  │  │  │  ├─ cart/               # CartDrawer · LineItem
│  │  │  │  ├─ checkout/           # AddressForm · PaymentMethods
│  │  │  │  ├─ drop/               # Countdown · StockMeter · PreorderBadge
│  │  │  │  └─ layout/             # Header · Footer · MobileNav
│  │  │  ├─ lib/
│  │  │  │  ├─ medusa/             # عميل مُولّد الأنواع
│  │  │  │  ├─ payments/
│  │  │  │  ├─ format/             # عملة · تاريخ هجري/ميلادي · أرقام
│  │  │  │  ├─ seo/
│  │  │  │  └─ analytics/
│  │  │  ├─ actions/               # Server Actions
│  │  │  ├─ hooks/
│  │  │  ├─ styles/
│  │  │  │  ├─ globals.css
│  │  │  │  └─ tokens.css          # رموز العلامة
│  │  │  └─ i18n/
│  │  │     ├─ ar.json
│  │  │     └─ en.json
│  │  ├─ public/fonts/             # IBM Plex Sans Arabic · Manrope
│  │  ├─ e2e/                      # Playwright
│  │  └─ next.config.ts
│  │
│  └─ backend/                     # Medusa v2
│     ├─ src/
│     │  ├─ modules/
│     │  │  ├─ drops/              # وحدة الإصدارات المحدودة
│     │  │  ├─ preorder/
│     │  │  ├─ moyasar/            # مزوّد دفع
│     │  │  ├─ tabby/
│     │  │  ├─ tamara/
│     │  │  └─ zatca/
│     │  ├─ workflows/             # تأكيد طلب · فوترة · إشعارات
│     │  ├─ subscribers/           # مستمعو الأحداث
│     │  ├─ jobs/                  # مهام مجدولة (تنظيف الحجوزات)
│     │  ├─ api/
│     │  │  ├─ store/
│     │  │  └─ admin/
│     │  └─ admin/                 # امتدادات لوحة الإدارة
│     ├─ migrations/
│     └─ medusa-config.ts
│
├─ packages/
│  ├─ types/                       # أنواع مشتركة
│  ├─ config/                      # eslint · tsconfig · tailwind أساسي
│  └─ ui-tokens/                   # ألوان · خطوط · مسافات (مصدر واحد)
│
├─ docs/
│  ├─ PLAN.md
│  ├─ ROADMAP.md
│  ├─ ARCHITECTURE.md
│  ├─ DESIGN-SYSTEM.md
│  └─ RUNBOOK.md                   # نشر · نسخ احتياطي · طوارئ
│
├─ .github/workflows/ci.yml
├─ docker-compose.yml              # postgres + redis محلياً
├─ turbo.json
└─ package.json
```

<div dir="rtl">

---

## 7. الإعداد والبيئة

### 7.1 الأدوات المطلوبة

| الأداة | الإصدار | الغرض |
|--------|---------|-------|
| Node.js | 22 LTS | التشغيل |
| pnpm | 9+ | مدير الحزم (workspaces) |
| Docker | أحدث | Postgres + Redis محلياً |
| Turborepo | 2+ | إدارة المونوريبو |
| Git | — | مع commit hooks عبر husky |

### 7.2 متغيّرات البيئة

**`apps/storefront/.env.local`**

</div>

```bash
NEXT_PUBLIC_SITE_URL=https://hadab.sa
NEXT_PUBLIC_DEFAULT_LOCALE=ar
NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_...
MEDUSA_ADMIN_API_KEY=...                    # خادمي فقط

# الدفع (مفاتيح عامة فقط في NEXT_PUBLIC_)
NEXT_PUBLIC_MOYASAR_PUBLISHABLE_KEY=pk_test_...
NEXT_PUBLIC_TABBY_PUBLIC_KEY=pk_test_...
NEXT_PUBLIC_TAMARA_PUBLIC_KEY=...

# الوسائط
NEXT_PUBLIC_MEDIA_CDN_URL=https://media.hadab.sa

# التحليلات
NEXT_PUBLIC_GA_MEASUREMENT_ID=G-...
META_CAPI_ACCESS_TOKEN=...
TIKTOK_EVENTS_ACCESS_TOKEN=...

# التحقق من الويب هوك
MOYASAR_WEBHOOK_SECRET=...
TABBY_WEBHOOK_SECRET=...
TAMARA_WEBHOOK_SECRET=...
REVALIDATE_SECRET=...
```

**`apps/backend/.env`**

```bash
DATABASE_URL=postgres://hadab:hadab@localhost:5432/hadab
REDIS_URL=redis://localhost:6379
JWT_SECRET=...                              # 32+ بايت عشوائي
COOKIE_SECRET=...
STORE_CORS=http://localhost:3000,https://hadab.sa
ADMIN_CORS=https://admin.hadab.sa

# الدفع (مفاتيح سرّية — لا تظهر أبداً في العميل)
MOYASAR_SECRET_KEY=sk_test_...
TABBY_SECRET_KEY=sk_test_...
TAMARA_API_TOKEN=...
TAMARA_NOTIFICATION_TOKEN=...

# التخزين
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=hadab-media

# البريد والرسائل
RESEND_API_KEY=re_...
FROM_EMAIL=noreply@hadab.sa
SMS_PROVIDER_KEY=...                        # OTP

# ZATCA
ZATCA_PROVIDER_API_KEY=...
ZATCA_VAT_NUMBER=3...
ZATCA_CR_NUMBER=1010...
ZATCA_ENV=sandbox                           # sandbox | production
```

<div dir="rtl">

### 7.3 أوامر التشغيل

</div>

```bash
pnpm install                  # تثبيت كل الحزم
docker compose up -d          # postgres + redis
pnpm db:migrate               # ترحيل المخطّط
pnpm db:seed                  # بيانات تجريبية (منتجات هدَب)
pnpm dev                      # الواجهة :3000 + الخلفية :9000 + الإدارة :9000/app

pnpm build                    # بناء إنتاجي
pnpm lint                     # ESLint + Prettier
pnpm typecheck                # tsc --noEmit
pnpm test                     # Vitest
pnpm test:e2e                 # Playwright
pnpm analyze                  # تحليل حجم الحزمة
```

<div dir="rtl">

### 7.4 الحسابات الخارجية المطلوبة (ابدأ بها فوراً — بعضها يستغرق أسابيع)

| الحساب | لماذا | زمن التفعيل المتوقّع | متى نبدأ |
|--------|-------|---------------------|----------|
| **سجل تجاري + رقم ضريبي** | شرط لكل بوابة دفع | موجود مسبقاً غالباً | فوراً |
| **Moyasar** | بوابة الدفع الأساسية | 3–10 أيام عمل | **الأسبوع 1** |
| **تابي** | تقسيط | 1–2 أسبوع | **الأسبوع 1** |
| **تمارا** | تقسيط | 1–2 أسبوع | **الأسبوع 1** |
| **Apple Pay Merchant ID** | يحتاج تحقّق نطاق | 2–5 أيام | الأسبوع 3 |
| **مزوّد ZATCA** | فوترة إلزامية | 1 أسبوع | الأسبوع 4 |
| **النطاق `hadab.sa`** | عبر مسجّل سعودي معتمد | 1–3 أيام | فوراً |
| Vercel / Cloudflare / Neon / Resend | بنية تحتية | فوري | الأسبوع 1 |
| Google Search Console + Merchant Center | SEO والتسوّق | فوري | الأسبوع 6 |
| شريك الشحن (سمسا/أرامكس) | التوصيل | 1–2 أسبوع | الأسبوع 4 |

> **تحذير المسار الحرج:** تفعيل بوابات الدفع والتقسيط هو أطول بند غير برمجي في المشروع، ولا يمكن تسريعه بالكود. **ابدأ أوراقه في اليوم الأول** حتى لو لم نكتب سطراً بعد. تأخّره أسبوعين يؤخّر الإطلاق أسبوعين.

---

## 8. نظام التصميم — التزام العلامة

### 8.1 الرموز (Design Tokens)

</div>

```css
:root {
  /* الألوان — الأساس */
  --hadab-ink:      #1F1F1F;   /* النص والأساسي */
  --hadab-sand:     #F5F2EC;   /* الخلفية */
  --hadab-camel:    #C6A77D;   /* الإبراز والأزرار الثانوية */
  --hadab-olive:    #556B4E;   /* ثانوي · حالات النجاح */

  /* مشتقّات محسوبة (تباين مُتحقّق منه) */
  --hadab-ink-70:   #565656;   /* نص ثانوي — 7.2:1 على الرملي ✓ */
  --hadab-ink-40:   #9B9B9B;   /* نص معطّل — للنص الكبير فقط */
  --hadab-line:     #E3DED4;   /* الحدود والفواصل */
  --hadab-surface:  #FFFFFF;   /* البطاقات فوق الخلفية */
  --hadab-error:    #8B3A2E;   /* أحمر ترابي منسجم مع اللوحة */

  /* الخطوط */
  --font-ar: "IBM Plex Sans Arabic", system-ui, sans-serif;
  --font-en: "Manrope", system-ui, sans-serif;

  /* السلّم النصّي — نسبة 1.25 */
  --text-xs: 0.8rem;  --text-sm: 0.9rem;  --text-base: 1rem;
  --text-lg: 1.25rem; --text-xl: 1.563rem; --text-2xl: 1.953rem;
  --text-3xl: 2.441rem; --text-4xl: 3.052rem;

  /* المسافات — سلّم 4px */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-6: 24px; --space-8: 32px; --space-12: 48px; --space-16: 64px;
  --space-24: 96px; --space-32: 128px;

  /* الحركة — هادئة ومقيّدة */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --dur-fast: 150ms; --dur-base: 250ms; --dur-slow: 400ms;

  --radius: 2px;   /* حواف شبه حادّة — أقرب لروح المينيمال النجدي */
}
```

<div dir="rtl">

### 8.2 قواعد التطبيق

1. **الرملي `#F5F2EC` هو الخلفية الافتراضية** لكل الصفحات — الأبيض النقي للبطاقات فقط، ليبقى للصور مساحة تتنفّس.
2. **الجملي `#C6A77D` للإبراز لا للنص.** تباينه مع الرملي 1.9:1 فقط — لا يُستخدم أبداً لنص صغير. الأزرار الجمليّة تحمل نصاً بلون `--hadab-ink`.
3. **الزيتوني للحالات الإيجابية** (تم الطلب، متوفّر) وكلمسة في اللوك بوك.
4. **الخطوط:** IBM Plex Sans Arabic بأوزان 400/500/600 فقط، وManrope للأرقام اللاتينية والـ SKU. تُستضاف ذاتياً بصيغة `woff2` مع `font-display: swap` و`unicode-range` مقسّم.
5. **مساحة بيضاء سخيّة:** لا يقل الهامش الرأسي بين الأقسام عن `--space-16` على الجوّال و`--space-32` على سطح المكتب.

---

## 9. المخاطر التقنية وكيفية تفاديها

| # | الخطر | الأثر | الاحتمال | التخفيف |
|---|-------|-------|----------|---------|
| 1 | **أداء الصور** — صور أزياء عالية الدقّة تقتل LCP على شبكات الجوّال | مرتفع | **مرتفع** | AVIF/WebP إلزامي؛ `next/image` بـ `sizes` صحيح؛ `priority` للصورة البطلة فقط؛ `blurhash` كعنصر نائب؛ تحميل كسول لبقية المعرض؛ **ميزانية أداء في CI تُفشل البناء إذا تجاوز LCP 2.5 ثانية** |
| 2 | **RTL مكسور** — انعكاس الأيقونات، اختلاط الأرقام اللاتينية بالعربية، محاذاة النماذج | متوسط | **مرتفع** | خصائص منطقية حصراً (`margin-inline-start` لا `margin-left`)؛ `dir="rtl"` على `<html>`؛ `Intl.NumberFormat('ar-SA')` للأسعار؛ عزل ثنائي الاتجاه (`bdi`) لأرقام التتبّع والـ SKU؛ **مراجعة بصرية RTL في كل PR** |
| 3 | **فشل الدفع أو ازدواجه** — انقطاع الشبكة بين البوابة والعميل | **حرج** | متوسط | الويب هوك مصدر الحقيقة لا عودة المتصفح؛ **مفتاح تكرار (idempotency key)** لكل محاولة؛ إعادة محاولة أُسّية للويب هوك؛ سجل تدقيق لكل انتقال حالة؛ **اختبار كل سيناريو فشل في sandbox قبل الإطلاق** |
| 4 | **البيع الزائد عند إطلاق كبسولة** — ذروة طلب على مخزون محدود | مرتفع | **مرتفع** | `SELECT … FOR UPDATE` في معاملة؛ حجز مؤقّت بانتهاء صلاحية؛ حدّ لكل عميل؛ **اختبار حمل بـ 200 طلب متزامن على قطعة واحدة قبل أي إطلاق حقيقي** |
| 5 | **تسريب مفاتيح سرّية** للعميل | **حرج** | منخفض | كل مفتاح سرّي في الخلفية حصراً؛ قاعدة ESLint تمنع استيراد `process.env` غير `NEXT_PUBLIC_` في مكوّنات العميل؛ فحص أسرار في CI |
| 6 | **عدم امتثال ZATCA** | مرتفع (غرامات) | متوسط | مزوّد معتمد لا بناء ذاتي؛ اختبار في sandbox؛ إبلاغ خلال 24 ساعة عبر طابور مع إعادة محاولة؛ QR على كل فاتورة |
| 7 | **تأخّر تفعيل بوابة الدفع** يعطّل الإطلاق | مرتفع | **مرتفع** | البدء بالأوراق في اليوم الأول؛ **طبقة تجريد للدفع** تسمح بتبديل Moyasar بـ Tap دون إعادة كتابة الدفع |
| 8 | **الهجمات الآلية** — روبوتات تشتري الإصدار المحدود | متوسط | متوسط | Cloudflare Turnstile عند الدفع؛ تحديد معدّل بالـ IP والحساب؛ حدّ لكل عميل؛ قائمة انتظار للإطلاقات الكبيرة |
| 9 | **a11y ضعيفة** تُكتشف متأخّراً | متوسط | متوسط | Radix كأساس؛ فحص `axe` آلي في CI؛ اختبار قارئ شاشة عربي (NVDA/VoiceOver) في المرحلة 5؛ حدّ تباين مفروض |
| 10 | **العبء التشغيلي لـ Medusa المُستضاف ذاتياً** | متوسط | متوسط | نسخ احتياطية آلية يومية مع **اختبار استرجاع فعلي**؛ مراقبة (Sentry + تنبيهات)؛ `RUNBOOK.md` مكتوب قبل الإطلاق؛ خطة تراجع للنشر |
| 11 | **زحف النطاق** يمدّ الـ 8 أسابيع إلى 16 | مرتفع | **مرتفع** | قائمة المؤجَّل في القسم 2.4 **مقفلة**؛ أي إضافة تدخل الـ backlog لا المرحلة الجارية |

---

## 10. معايير الجودة الملزمة

| المعيار | الحدّ الأدنى | كيف يُفرض |
|---------|-------------|-----------|
| LCP (جوّال 4G) | < 2.5 ثانية | Lighthouse CI — يُفشل البناء |
| CLS | < 0.1 | Lighthouse CI |
| INP | < 200 مللي ثانية | Vercel Analytics ميدانياً |
| حجم JS الأولي | < 120 KB مضغوط | `size-limit` في CI |
| Lighthouse a11y | ≥ 95 | CI |
| تباين النص | ≥ 4.5:1 (عادي) · 3:1 (كبير) | فحص آلي + مراجعة |
| تغطية الاختبار | ≥ 60% للمنطق الحرج (دفع/مخزون) | Vitest في CI |
| E2E | مسار الشراء كاملاً يمرّ | Playwright في CI |
| TypeScript | `strict: true` · صفر `any` | `tsc --noEmit` في CI |

---

## 11. المصادر المُراجَعة (أغسطس 2026)

- [Tap Payments vs HyperPay vs Moyasar — مقارنة السعودية 2026](https://logiolegion.com/blogs/tap-payments-vs-hyperpay-vs-moyasar-saudi-arabia-2026)
- [دليل تكامل بوابات الدفع في السعودية — مدى · HyperPay · Moyasar](https://logiolegion.com/blogs/payment-gateway-integration-saudi-arabia-developer-guide)
- [تمارا مقابل تابي — الرسوم والتسوية للتجارة السعودية 2026](https://logiolegion.com/blogs/tamara-vs-tabby-merchant-fees-mdr-rates-saudi-arabia-2026)
- [تكامل التقسيط في الدفع — تمارا وتابي 2026](https://logiolegion.com/blogs/bnpl-integration-ecommerce-checkout-saudi-arabia-tamara-tabby)
- [واجهة Medusa الرسمية بـ Next.js](https://docs.medusajs.com/resources/nextjs-starter)
- [ZATCA المرحلة الثانية — الموجة 24 والمتطلبات 2026](https://www.flick.network/en-sa/zatca-wave-24-phase-2-einvoicing-2026-guide)
- [دليل ZATCA المرحلة الثانية للمنشآت الصغيرة](https://qeemahcloud.com/en/blog/complete-zatca-phase-2-einvoicing-requirements-guide/)

> **ملاحظة:** أرقام العمولات أعلاه من مصادر ثانوية للمقارنة التوجيهية فقط. **اطلب عرض سعر رسمياً** من Moyasar وTap قبل الالتزام — الأسعار تُتفاوض بحسب الحجم.

</div>
