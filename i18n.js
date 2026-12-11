"use strict";
/* RAMZ — bilingual presentation layer.
   The detection engine (engine.js) is intentionally untouched; this file only
   translates UI text, check labels and report copy. */
(function (G) {
  const dict = {
    en: {
      "app.title": "RAMZ — Passport MRZ Check",
      "brand.tagline": "Passport MRZ intelligence",
      "lang.label": "Language",
      "install": "Install app",
      "offline.preparing": "Preparing offline OCR files…",
      "offline.ready": "Offline ready · OCR runs on this device",
      "offline.unsupported": "Offline mode is not supported in this browser.",
      "offline.failed": "Could not prepare offline mode. Refresh the page.",
      "offline.hint": "For installation, open the Chrome menu if the install button is hidden.",
      "hero.eyebrow": "Private · Offline · ICAO Doc 9303",
      "hero.title": "Read the MRZ. Verify the story.",
      "hero.sub": "A local-first passport MRZ reader with ICAO checks, fraud signals and printed-data comparison. Your images never leave this device.",
      "nav.scan": "Scan",
      "nav.manual": "Manual",
      "nav.about": "Method & accuracy",
      "scan.title": "Scan the data page",
      "scan.desc": "Photograph the two MRZ lines at the bottom of the data page, or drop an image. Keep them straight and well lit.",
      "scan.camera": "Use camera",
      "scan.upload": "Choose image",
      "scan.drop": "or drop an image here",
      "scan.formats": "JPG, PNG or HEIC · processed locally",
      "scan.vizLabel": "Printed data language",
      "scan.vizHint": "Used only to compare printed fields with the MRZ. Try English first for bilingual passports.",
      "scan.preview": "Passport preview",
      "manual.title": "Try a sample",
      "manual.desc": "Tap a sample to fill the two lines, or type them yourself. Tampered samples should be flagged.",
      "manual.refresh": "New samples",
      "manual.samplesError": "Could not generate samples.",
      "editor.title": "MRZ lines",
      "editor.line1": "Line 1",
      "editor.line2": "Line 2",
      "editor.check": "Run checks",
      "editor.checking": "Checking…",
      "editor.hint": "Exactly 44 characters per line. Fields are highlighted after the check.",
      "editor.empty": "Type the two lines or scan a passport to begin.",
      "editor.needInput": "Enter the two MRZ lines or scan a passport first.",
      "result.imageUnreadTitle": "Image could not be read clearly — no verdict",
      "result.imageUnreadBody": "The recognized characters do not make sense ({n} basic items such as document type, country code or dates failed). That means the reading is wrong, not that the passport is forged.",
      "result.imageUnreadTip": "Try photographing the bottom two lines up close, passport flat and straight, in good light without glare. Or type the two lines above and press Check.",
      "result.error": "Something went wrong during the check ({msg}). Please try again.",
      "report.risk": "Risk score out of 100",
      "report.riskShort": "risk",
      "report.resultLabel": "Result",
      "report.passed": "{pass} of {total} checks passed",
      "report.mrzTitle": "MRZ after checking",
      "report.legendFail": "Failed",
      "report.legendRead": "Likely reading error",
      "report.legendWarn": "Note",
      "report.fixes": "{n} character(s) corrected from OCR:",
      "report.fieldsTitle": "Extracted data",
      "report.vizTitle": "Printed data (VIZ) vs MRZ",
      "report.vizDesc": "Preliminary reading of the printed fields in the selected language. A different spelling of a name needs review. Field differences warrant review but do not prove forgery.",
      "report.viz.field": "Field",
      "report.viz.printed": "Printed",
      "report.viz.mrz": "MRZ",
      "report.viz.comparison": "Comparison",
      "report.viz.match": "Match",
      "report.viz.different": "Mismatch · review",
      "report.viz.review": "Review name spelling",
      "report.viz.unread": "Reading uncertain",
      "report.viz.fromFull": "(from full name)",
      "report.checksTitle": "Checks ({n})",
      "report.expected": "Expected",
      "report.found": "Found",
      "report.exportPdf": "Save report as PDF",
      "report.downloadJson": "Download JSON",
      "report.disclaimer": "The result is a fraud indicator based on the MRZ, not a final legal verdict.",
      "fields.surname": "Surname",
      "fields.given_names": "Given names",
      "fields.full_name": "Full name",
      "fields.passport_no": "Passport no.",
      "fields.nationality": "Nationality",
      "fields.issuer": "Issuing country",
      "fields.dob": "Date of birth",
      "fields.sex": "Sex",
      "fields.expiry": "Expiry date",
      "fields.personal_no": "Personal no.",
      "fields.none": "—",
      "sex.M": "Male",
      "sex.F": "Female",
      "sex.X": "Unspecified",
      "level.clean": "Clean",
      "level.notice": "Notice",
      "level.suspicious": "Suspicious",
      "level.high": "High suspicion",
      "summary.all": "All checks passed.",
      "summary.notes": "{n} minor note(s).",
      "summary.failed": "{n} check(s) failed",
      "summary.reads": "{n} likely reading error(s) — review the highlighted characters",
      "summary.join": " and ",
      "summary.sep": ": ",
      "stats.clean": "{n} clean passports → false-positive rate: {rate}%",
      "stats.tamperHeader": "Tampering type ({n} samples each)",
      "stats.detected": "Detected",
      "stats.loading": "Loading…",
      "stats.error": "Could not load metrics.",
      "stats.run": "Run the evaluation first.",
      "about.howTitle": "How RAMZ works",
      "about.step1Title": "Reads the image locally",
      "about.step1": "An LSTM neural network trained on the passport OCR-B font runs inside your browser. It tries several image treatments and keeps the reading whose check digits pass. The image is never uploaded or stored.",
      "about.step2Title": "Corrects reading errors",
      "about.step2": "Confusable characters (O/0, I/1, S/5, B/8) are fixed by field type. Characters the readings disagree on are marked as uncertain.",
      "about.step3Title": "Runs ICAO checks",
      "about.step3": "More than 20 checks from ICAO Doc 9303: five check digits, date validity, expiry, age, sex, country codes, name format and country-specific passport-number formats.",
      "about.step4Title": "Scores the risk",
      "about.step4": "A suspicion score from 0 to 100 uses severity weights, with a report explaining each finding and highlighting the exact character.",
      "about.step5Title": "Separates OCR errors from tampering",
      "about.step5": "When a check fails at a character the OCR readings disagreed on, RAMZ says “review this character” instead of accusing the passport.",
      "about.accuracyTitle": "Measured accuracy",
      "about.accuracyDesc": "Measured on images generated with the real passport OCR-B font, with skew, blur, shadow, noise and compression like phone photos.",
      "about.metric1": "Character read accuracy",
      "about.metric1v": "99.7%",
      "about.metric2": "Clean passports not flagged",
      "about.metric2v": "29 / 30",
      "about.metric3": "Tampered passports detected",
      "about.metric3v": "48 / 48",
      "about.methodology": "Method: each image is read several times with different treatments. A character the readings disagree on is treated as a possible reading error; a printed digit every reading agrees on whose check digit fails is treated as a tampering signal. A failed check is only marked as a reading error if at least one reading passed it.",
      "about.evalTitle": "Synthetic benchmark",
      "about.evalDesc": "Real forged-passport data is confidential, so a generator produces synthetic passports with 100% correct check digits, then tampers with them in several ways and measures the system.",
      "about.limitsTitle": "Honest limits",
      "about.limit1": "Line 1 (name and country) and nationality are not part of the international check-digit calculation, so changing them cannot be detected from the MRZ alone.",
      "about.limit2": "A skilled forger who recomputes the check digits will not be caught by the MRZ. The next step is comparing the MRZ with the printed page and reading the NFC chip.",
      "about.limit3": "The result is therefore a suspicion indicator, not a final verdict.",
      "about.privacyTitle": "Privacy by design",
      "about.privacy1": "Images are read in your browser and are never uploaded or stored.",
      "about.privacy2": "OCR models are cached on your device for offline use.",
      "about.privacy3": "No passport data leaves this page. Reports are downloaded only when you ask.",
      "footer.privacy": "Images stay on your device · No uploads · No storage",
      "footer.disclaimer": "A fraud indicator, not a legal verdict.",
      "status.preparing": "Preparing the passport OCR model… (first run takes a few seconds)",
      "status.locate": "Locating the MRZ lines…",
      "status.progress": "Reading characters… {p}%",
      "status.readN": "Reading characters… (pass {n})",
      "status.alt": "Trying another reading method…",
      "status.noMrz": "Could not find the two MRZ lines. Move closer to the bottom two lines, keep them straight, or type them below.",
      "status.viz": "Reading printed fields for comparison…",
      "status.done": "✓ Lines read. Review them if you like — checks are running now.",
      "status.imageError": "The image could not be opened.",
      "status.ocrError": "Could not read the image.",
      "status.engineError": "The OCR engine failed to load. Connect once to finish caching the OCR files.",
      "status.unread": "The image could not be read clearly — no verdict.",
      "conf.unclear": "⚠️ The image is not clear enough — results may be affected. Retake it in better light with the lines straight and close.",
      "conf.fallback": "The font does not look like standard passport OCR-B, so the general model was used — review the two lines.",
      "conf.low": "{n} characters were read with low confidence — review the lines if you wish.",
      "sample.icao": "Official ICAO specimen (Doc 9303)",
      "sample.clean": "Valid synthetic passport",
      "sample.dob": "Tampered: date-of-birth digit changed",
      "sample.expiry": "Tampered: expiry digit changed",
      "sample.passport": "Tampered: passport-number digit changed",
      "sample.recompute": "Tampered: dates recomputed (professional forgery)",
      "stats.type.name_char": "Name character changed",
      "stats.type.dob_digit": "Date-of-birth digit changed",
      "stats.type.expiry_digit": "Expiry digit changed (extended validity)",
      "stats.type.passport_digit": "Passport-number digit changed",
      "stats.type.nationality": "Nationality changed",
      "stats.type.check_digit_only": "Check digit changed only",
      "stats.type.recompute": "Dates recomputed with all check digits (professional forgery)",
      "checks.FMT_LEN_1": "Line 1 length is valid (44 characters).",
      "checks.FMT_LEN_2": "Line 2 length is valid (44 characters).",
      "checks.FMT_LEN_1_fail": "Line 1 length is invalid: it must be 44 characters.",
      "checks.FMT_LEN_2_fail": "Line 2 length is invalid: it must be 44 characters.",
      "checks.FMT_CHARS_1": "All characters in line 1 are allowed.",
      "checks.FMT_CHARS_2": "All characters in line 2 are allowed.",
      "checks.FMT_CHARS_1_fail": "Line 1 contains characters not allowed in the MRZ (allowed: A-Z, 0-9, <).",
      "checks.FMT_CHARS_2_fail": "Line 2 contains characters not allowed in the MRZ (allowed: A-Z, 0-9, <).",
      "checks.FMT_DOCTYPE": "Document type is passport (P).",
      "checks.FMT_DOCTYPE_fail": "Line 1 must start with P (passport).",
      "checks.CD_PASSPORT": "Passport-number check digit is valid.",
      "checks.CD_PASSPORT_fail": "Passport-number check digit is invalid.",
      "checks.CD_DOB": "Date-of-birth check digit is valid.",
      "checks.CD_DOB_fail": "Date-of-birth check digit is invalid.",
      "checks.CD_EXPIRY": "Expiry-date check digit is valid.",
      "checks.CD_EXPIRY_fail": "Expiry-date check digit is invalid.",
      "checks.CD_PERSONAL": "Personal-number check digit is valid.",
      "checks.CD_PERSONAL_fail": "Personal-number check digit is invalid.",
      "checks.CD_COMPOSITE": "Composite check digit is valid.",
      "checks.CD_COMPOSITE_fail": "Composite check digit is invalid — something in line 2 was changed.",
      "checks.LG_DOB_FUTURE": "Date of birth is in the future.",
      "checks.LG_DOB_VALID": "Date of birth is a valid date.",
      "checks.LG_DOB_VALID_fail": "Date of birth is not a valid date.",
      "checks.LG_EXP_VALID": "Expiry date is a valid date.",
      "checks.LG_EXP_VALID_fail": "Expiry date is not a valid date.",
      "checks.LG_EXP_AFTER_DOB": "Expiry date is after date of birth.",
      "checks.LG_EXP_AFTER_DOB_fail": "Expiry date is before date of birth.",
      "checks.LG_EXPIRED": "Passport is valid.",
      "checks.LG_EXPIRED_fail": "Passport has expired.",
      "checks.LG_EXPIRED_warn": "Passport has expired.",
      "checks.LG_EXP_TOO_FAR": "Expiry date is more than 10 years away — no passport has that validity.",
      "checks.LG_AGE": "Age is plausible ({age} years).",
      "checks.LG_AGE_fail": "Age is implausible ({age} years).",
      "checks.LG_SEX": "Sex field is valid.",
      "checks.LG_SEX_fail": "Sex field must be M, F or <.",
      "checks.LG_ISSUER": "Issuing country code is valid ({code}).",
      "checks.LG_ISSUER_fail": "Issuing country code is not in the country list ({code}).",
      "checks.LG_NATIONALITY": "Nationality code is valid ({code}).",
      "checks.LG_NATIONALITY_fail": "Nationality code is not in the country list ({code}).",
      "checks.LG_ISSUER_NAT": "Nationality differs from issuing country (may be normal, but worth a look).",
      "checks.LG_NAME": "Name format is valid.",
      "checks.LG_NAME_fail_empty": "Surname is empty.",
      "checks.LG_NAME_fail_chars": "Name field contains digits or symbols.",
      "checks.LG_NAME_warn": "Unusual gap inside the name.",
      "checks.CT_PASSPORT_FMT": "Passport number matches the {country} format.",
      "checks.CT_PASSPORT_FMT_fail": "Passport number does not match the {country} format (expected: {note})."
    },
    ar: {
      "app.title": "رمز — فحص جوازات السفر",
      "brand.tagline": "فحص سطور MRZ وكشف التلاعب",
      "lang.label": "اللغة",
      "install": "ثبّت التطبيق",
      "offline.preparing": "جاري تجهيز ملفات القراءة للعمل بدون إنترنت…",
      "offline.ready": "جاهز للعمل بدون إنترنت · القراءة على جهازك",
      "offline.unsupported": "التشغيل دون إنترنت غير مدعوم في المتصفح الحالي.",
      "offline.failed": "تعذّر تجهيز وضع بدون إنترنت. حدّث الصفحة.",
      "offline.hint": "للتثبيت افتح قائمة كروم لو زر التثبيت مش ظاهر.",
      "hero.eyebrow": "خصوصية · بدون إنترنت · ICAO Doc 9303",
      "hero.title": "اقرأ الـ MRZ. وتحقق من الحكاية.",
      "hero.sub": "قارئ MRZ محلي للجوازات مع فحوصات ICAO ومؤشرات التلاعب ومقارنة البيانات المطبوعة. صورتك ما بتسيبش جهازك.",
      "nav.scan": "صورة الجواز",
      "nav.manual": "كتابة يدوية",
      "nav.about": "الدقة والطريقة",
      "scan.title": "صوّر صفحة البيانات",
      "scan.desc": "صوّر سطري الـ MRZ اللي تحت الصفحة، أو اسحب صورة. خليهم مستقيمين وفي إضاءة كويسة.",
      "scan.camera": "صوّر بالكاميرا",
      "scan.upload": "اختار صورة",
      "scan.drop": "أو اسحب الصورة هنا",
      "scan.formats": "JPG أو PNG أو HEIC · المعالجة على جهازك",
      "scan.vizLabel": "لغة البيانات المطبوعة",
      "scan.vizHint": "بتُستخدم بس لمقارنة البيانات المطبوعة بالـ MRZ. جرّب English الأول للجوازات ثنائية اللغة.",
      "scan.preview": "معاينة الصورة",
      "manual.title": "جرّب عينة",
      "manual.desc": "دوس على عينة تملأ السطرين، أو اكتبهم بنفسك. العينات المتلاعب فيها لازم تتعلّم.",
      "manual.refresh": "عينات جديدة",
      "manual.samplesError": "مقدرتش أعمل العينات.",
      "editor.title": "سطور الـ MRZ",
      "editor.line1": "السطر الأول",
      "editor.line2": "السطر التاني",
      "editor.check": "افحص",
      "editor.checking": "جاري الفحص…",
      "editor.hint": "44 حرف لكل سطر بالظبط. الحقول بتتعلّم بعد الفحص.",
      "editor.empty": "اكتب السطرين أو صوّر الجواز للبدء.",
      "editor.needInput": "اكتب السطرين الأول أو صوّر الجواز.",
      "result.imageUnreadTitle": "الصورة ماتقرتش كويس — مفيش حكم",
      "result.imageUnreadBody": "الحروف اللي اتقرت مش منطقية ({n} حاجات أساسية زي نوع الوثيقة أو كود الدولة أو التواريخ). ده معناه إن القراية غلط مش إن الجواز مزوّر.",
      "result.imageUnreadTip": "جرّب: صوّر السطرين اللي تحت الصفحة من قريب، والجواز مفرود ومستقيم، في إضاءة كويسة ومن غير لمعة. أو اكتب السطرين فوق ودوس «افحص».",
      "result.error": "حصلت مشكلة في الفحص ({msg}). جرّب تاني.",
      "report.risk": "درجة الاشتباه من 100",
      "report.riskShort": "خطر",
      "report.resultLabel": "النتيجة",
      "report.passed": "{pass} فحص عدّى من {total}",
      "report.mrzTitle": "الـ MRZ بعد الفحص",
      "report.legendFail": "فشل",
      "report.legendRead": "غالباً خطأ قراءة",
      "report.legendWarn": "ملاحظة",
      "report.fixes": "اتصلّح {n} حرف من القراءة تلقائياً:",
      "report.fieldsTitle": "البيانات المقروءة",
      "report.vizTitle": "مقارنة البيانات المطبوعة (VIZ) مع MRZ",
      "report.vizDesc": "قراءة مبدئية للحقول المطبوعة حسب اللغة المختارة. الاسم بكتابة مختلفة يحتاج مراجعة. اختلاف الحقول يستدعي المراجعة ولا يثبت التزوير.",
      "report.viz.field": "الحقل",
      "report.viz.printed": "المطبوع",
      "report.viz.mrz": "MRZ",
      "report.viz.comparison": "المقارنة",
      "report.viz.match": "متطابق",
      "report.viz.different": "غير متطابق · راجع الصورة",
      "report.viz.review": "راجع اختلاف كتابة الاسم",
      "report.viz.unread": "القراءة غير مؤكدة",
      "report.viz.fromFull": "(من الاسم الكامل)",
      "report.checksTitle": "الفحوصات ({n})",
      "report.expected": "المتوقع",
      "report.found": "الموجود",
      "report.exportPdf": "حفظ التقرير PDF",
      "report.downloadJson": "تنزيل JSON",
      "report.disclaimer": "النتيجة مؤشر اشتباه مبني على فحص الـ MRZ، مش حكم قانوني نهائي.",
      "fields.surname": "الاسم الأخير",
      "fields.given_names": "الاسم",
      "fields.full_name": "الاسم الكامل",
      "fields.passport_no": "رقم الجواز",
      "fields.nationality": "الجنسية",
      "fields.issuer": "الدولة المُصدِرة",
      "fields.dob": "تاريخ الميلاد",
      "fields.sex": "النوع",
      "fields.expiry": "تاريخ الانتهاء",
      "fields.personal_no": "الرقم الشخصي",
      "fields.none": "—",
      "sex.M": "ذكر",
      "sex.F": "أنثى",
      "sex.X": "غير محدد",
      "level.clean": "سليم",
      "level.notice": "تنبيه",
      "level.suspicious": "مشبوه",
      "level.high": "عالي الاشتباه",
      "summary.all": "كل الفحوصات عدّت.",
      "summary.notes": "فيه {n} ملاحظة بسيطة.",
      "summary.failed": "{n} فحص فشل",
      "summary.reads": "{n} غالباً خطأ قراءة (راجع الحروف الملوّنة)",
      "summary.join": " و",
      "summary.sep": ": ",
      "stats.clean": "{n} جواز سليم ← إنذارات كاذبة: {rate}%",
      "stats.tamperHeader": "نوع التلاعب ({n} عينة لكل نوع)",
      "stats.detected": "اتكشف",
      "stats.loading": "جاري التحميل…",
      "stats.error": "مقدرتش أحمّل الأرقام.",
      "stats.run": "شغّل evaluate.py الأول.",
      "about.howTitle": "RAMZ بيشتغل إزاي؟",
      "about.step1Title": "بيقرا الصورة على جهازك",
      "about.step1": "شبكة عصبية LSTM متدربة على خط OCR-B بتاع الجوازات، بتشتغل جوه المتصفح. بتجرب كذا معالجة للصورة وتختار القراءة اللي أرقام التحقق فيها بتعدّي. الصورة مابتتبعتش ومابتتحفظش.",
      "about.step2Title": "بيصحّح أخطاء القراءة",
      "about.step2": "الحروف اللي بتتلخبط (O/0، I/1، S/5، B/8) بتتصلّح حسب نوع الخانة. الحرف اللي القراءات بتختلف عليه بيتعلّم كحرف مش مؤكد.",
      "about.step3Title": "بيشتغل فحوصات ICAO",
      "about.step3": "أكتر من 20 فحص حسب ICAO Doc 9303: أرقام التحقق الخمسة، صحة التواريخ، الصلاحية، العمر، الجنس، أكواد الدول، صيغة الاسم، وشكل رقم الجواز حسب الدولة.",
      "about.step4Title": "بيحسب درجة الاشتباه",
      "about.step4": "درجة من 100 بأوزان حسب خطورة كل فحص، مع تقرير بيشرح كل نتيجة وبيعلّم مكان الحرف بالظبط.",
      "about.step5Title": "بيفرّق بين غلطة القراءة والتزوير",
      "about.step5": "لو الفحص فشل عند حرف القراءة فيه مش مؤكدة، بيقول «راجع الحرف» بدل ما يتهم الجواز.",
      "about.accuracyTitle": "الدقة المقاسة",
      "about.accuracyDesc": "اتقاست على صور متولّدة بخط OCR-B الحقيقي بتاع الجوازات، ومعاها ميل وغباش وظل وضوضاء وضغط زي صور الموبايل.",
      "about.metric1": "دقة قراءة الحروف",
      "about.metric1v": "99.7%",
      "about.metric2": "جوازات سليمة ماطلعتش «مشبوه»",
      "about.metric2v": "29 من 30",
      "about.metric3": "جوازات مزورة متصورة واتكشفت",
      "about.metric3v": "48 من 48",
      "about.methodology": "الطريقة: الصورة بتتقري كذا مرة بمعالجات مختلفة. الحرف اللي القراءات بتختلف عليه بيتعامل على إنه «غلطة قراءة محتملة»، أما الرقم المطبوع اللي كل القراءات متفقة عليه وأرقام التحقق بتاعته غلط، فبيتعامل على إنه اشتباه تزوير. والفحص الفاشل مابيتحسبش «غلطة قراءة» إلا لو قراية واحدة على الأقل عدّته.",
      "about.evalTitle": "القياس على بيانات مولّدة",
      "about.evalDesc": "مفيش داتا حقيقية لجوازات مزورة متاحة (بيانات سرية)، فعملنا مولّد بيطلع جوازات وهمية بأرقام تحقق صحيحة 100%، وبعدين بيتلاعب فيها بأنواع مختلفة، ونقيس النظام عليها.",
      "about.limitsTitle": "حدود النظام (بأمانة)",
      "about.limit1": "السطر الأول (الاسم والدولة) والجنسية مش داخلين في حسبة أرقام التحقق حسب المعيار الدولي، فتغييرهم مابيتكشفش من الـ MRZ لوحده.",
      "about.limit2": "المزوّر المحترف اللي بيعيد حساب أرقام التحقق مش هيتكشف من الـ MRZ. الحل في المرحلة الجاية: مقارنة الـ MRZ بالبيانات المطبوعة في الصفحة، وقراءة الشريحة الإلكترونية (NFC).",
      "about.limit3": "علشان كده النتيجة «مؤشر اشتباه» مش حكم نهائي.",
      "about.privacyTitle": "الخصوصية أولاً",
      "about.privacy1": "الصور بتتقري جوه المتصفح ومابتتبعتش ومابتتحفظش.",
      "about.privacy2": "موديلات القراءة بتتخزن على جهازك للعمل بدون إنترنت.",
      "about.privacy3": "مفيش بيانات جواز بتسيب الصفحة. التقرير بيتنزّل بس لما تطلبه.",
      "footer.privacy": "الصورة على جهازك · مفيش رفع · مفيش تخزين",
      "footer.disclaimer": "مؤشر اشتباه مش حكم قانوني.",
      "status.preparing": "بجهّز موديل قراءة حروف الجوازات… (أول مرة بس بياخد ثواني)",
      "status.locate": "بدوّر على مكان السطرين في الصورة…",
      "status.progress": "بقرا الحروف… {p}%",
      "status.readN": "بقرا الحروف… (قراية {n})",
      "status.alt": "بجرب طريقة قراءة تانية…",
      "status.noMrz": "ملقيتش سطري الـ MRZ في الصورة. قرّب الكاميرا على السطرين اللي تحت الصفحة وخليهم مستقيمين، أو اكتبهم بإيدك تحت.",
      "status.viz": "بقرا البيانات المطبوعة أعلى الصفحة للمقارنة…",
      "status.done": "✓ اتقرا السطرين. راجعهم لو حابب، والفحص شغال دلوقتي.",
      "status.imageError": "الصورة مش مقروءة.",
      "status.ocrError": "حصلت مشكلة في قراءة الصورة.",
      "status.engineError": "تحميل محرك القراءة فشل. اتصل بالإنترنت مرة واحدة علشان ملفات القراءة تكمّل وتشتغل بدون إنترنت.",
      "status.unread": "الصورة ماتقرتش بوضوح — مفيش حكم.",
      "conf.unclear": "⚠️ الصورة مش واضحة كفاية — النتيجة ممكن تتأثر. صوّر تاني في إضاءة أحسن والسطرين مستقيمين وقريبين.",
      "conf.fallback": "الخط في الصورة مش خط الجوازات المعتاد (OCR-B)، فاتقرت بطريقة عامة — راجع السطرين.",
      "conf.low": "في {n} حرف القراءة فيهم مش أكيدة — راجع السطرين لو حابب.",
      "sample.icao": "عينة ICAO الرسمية (Doc 9303)",
      "sample.clean": "جواز وهمي سليم",
      "sample.dob": "متلاعب فيه: تغيير رقم في تاريخ الميلاد",
      "sample.expiry": "متلاعب فيه: تغيير رقم في تاريخ الانتهاء (تمديد الصلاحية)",
      "sample.passport": "متلاعب فيه: تغيير رقم في رقم الجواز",
      "sample.recompute": "متلاعب فيه: تزوير محترف — تغيير الميلاد وإعادة حساب أرقام التحقق",
      "stats.type.name_char": "تغيير حرف في الاسم",
      "stats.type.dob_digit": "تغيير رقم في تاريخ الميلاد",
      "stats.type.expiry_digit": "تغيير رقم في تاريخ الانتهاء (تمديد الصلاحية)",
      "stats.type.passport_digit": "تغيير رقم في رقم الجواز",
      "stats.type.nationality": "تغيير الجنسية",
      "stats.type.check_digit_only": "تغيير رقم تحقق بس",
      "stats.type.recompute": "تغيير تاريخ الميلاد مع إعادة حساب كل أرقام التحقق (تزوير محترف)",
      "checks.FMT_LEN_1": "طول السطر الأول صحيح (44 حرف).",
      "checks.FMT_LEN_2": "طول السطر التاني صحيح (44 حرف).",
      "checks.FMT_LEN_1_fail": "طول السطر الأول غلط: لازم 44 حرف.",
      "checks.FMT_LEN_2_fail": "طول السطر التاني غلط: لازم 44 حرف.",
      "checks.FMT_CHARS_1": "حروف السطر الأول كلها مسموحة.",
      "checks.FMT_CHARS_2": "حروف السطر التاني كلها مسموحة.",
      "checks.FMT_CHARS_1_fail": "في السطر الأول حروف مش مسموحة في الـ MRZ (المسموح A-Z و0-9 و<).",
      "checks.FMT_CHARS_2_fail": "في السطر التاني حروف مش مسموحة في الـ MRZ (المسموح A-Z و0-9 و<).",
      "checks.FMT_DOCTYPE": "نوع الوثيقة جواز سفر (P).",
      "checks.FMT_DOCTYPE_fail": "السطر الأول لازم يبدأ بـ P (جواز سفر).",
      "checks.CD_PASSPORT": "رقم التحقق بتاع رقم الجواز صحيح.",
      "checks.CD_PASSPORT_fail": "رقم التحقق بتاع رقم الجواز غلط.",
      "checks.CD_DOB": "رقم التحقق بتاع تاريخ الميلاد صحيح.",
      "checks.CD_DOB_fail": "رقم التحقق بتاع تاريخ الميلاد غلط.",
      "checks.CD_EXPIRY": "رقم التحقق بتاع تاريخ الانتهاء صحيح.",
      "checks.CD_EXPIRY_fail": "رقم التحقق بتاع تاريخ الانتهاء غلط.",
      "checks.CD_PERSONAL": "رقم التحقق بتاع الرقم الشخصي صحيح.",
      "checks.CD_PERSONAL_fail": "رقم التحقق بتاع الرقم الشخصي غلط.",
      "checks.CD_COMPOSITE": "رقم التحقق النهائي (المجمّع) صحيح.",
      "checks.CD_COMPOSITE_fail": "رقم التحقق النهائي (المجمّع) غلط — في حاجة اتغيّرت في السطر التاني.",
      "checks.LG_DOB_FUTURE": "تاريخ الميلاد في المستقبل.",
      "checks.LG_DOB_VALID": "تاريخ الميلاد تاريخ صحيح.",
      "checks.LG_DOB_VALID_fail": "تاريخ الميلاد مش صحيح.",
      "checks.LG_EXP_VALID": "تاريخ الانتهاء تاريخ صحيح.",
      "checks.LG_EXP_VALID_fail": "تاريخ الانتهاء مش صحيح.",
      "checks.LG_EXP_AFTER_DOB": "تاريخ الانتهاء بعد الميلاد.",
      "checks.LG_EXP_AFTER_DOB_fail": "تاريخ الانتهاء قبل تاريخ الميلاد.",
      "checks.LG_EXPIRED": "الجواز ساري.",
      "checks.LG_EXPIRED_fail": "الجواز منتهي الصلاحية.",
      "checks.LG_EXPIRED_warn": "الجواز منتهي الصلاحية.",
      "checks.LG_EXP_TOO_FAR": "تاريخ الانتهاء بعيد أكتر من 10 سنين — مفيش جواز بالصلاحية دي.",
      "checks.LG_AGE": "العمر منطقي ({age} سنة).",
      "checks.LG_AGE_fail": "العمر مش منطقي ({age} سنة).",
      "checks.LG_SEX": "خانة النوع صحيحة.",
      "checks.LG_SEX_fail": "خانة النوع لازم تبقى M أو F أو <.",
      "checks.LG_ISSUER": "كود الدولة المُصدِرة موجود ({code}).",
      "checks.LG_ISSUER_fail": "كود الدولة المُصدِرة مش موجود في قايمة الدول ({code}).",
      "checks.LG_NATIONALITY": "كود الجنسية موجود ({code}).",
      "checks.LG_NATIONALITY_fail": "كود الجنسية مش موجود في قايمة الدول ({code}).",
      "checks.LG_ISSUER_NAT": "الجنسية مختلفة عن الدولة المُصدِرة (ممكن تبقى طبيعية، بس تستاهل نظرة).",
      "checks.LG_NAME": "صيغة الاسم صحيحة.",
      "checks.LG_NAME_fail_empty": "الاسم الأخير فاضي.",
      "checks.LG_NAME_fail_chars": "خانة الاسم فيها أرقام أو رموز.",
      "checks.LG_NAME_warn": "في فراغ غريب جوه الاسم.",
      "checks.CT_PASSPORT_FMT": "رقم الجواز مطابق لشكل جوازات {country}.",
      "checks.CT_PASSPORT_FMT_fail": "رقم الجواز مش مطابق لشكل جوازات {country} (المتوقع: {note})."
    }
  };

  const COUNTRY_EN = {
    EGY: "Egypt", SAU: "Saudi Arabia", ARE: "United Arab Emirates", JOR: "Jordan", KWT: "Kuwait",
    QAT: "Qatar", BHR: "Bahrain", OMN: "Oman", SDN: "Sudan", LBY: "Libya", TUN: "Tunisia",
    DZA: "Algeria", MAR: "Morocco", IRQ: "Iraq", SYR: "Syria", LBN: "Lebanon", PSE: "Palestine",
    YEM: "Yemen", TUR: "Türkiye", FRA: "France", GBR: "United Kingdom", USA: "United States",
    DEU: "Germany", D: "Germany", ITA: "Italy", ESP: "Spain", CAN: "Canada", CHN: "China",
    IND: "India", UTO: "ICAO specimen (Utopia)"
  };

  const SAMPLE_KEYS = {
    "عينة ICAO الرسمية (Doc 9303)": "sample.icao",
    "جواز وهمي سليم": "sample.clean",
    "متلاعب فيه: تغيير رقم في تاريخ الميلاد": "sample.dob",
    "متلاعب فيه: تغيير رقم في تاريخ الانتهاء (تمديد الصلاحية)": "sample.expiry",
    "متلاعب فيه: تغيير رقم في رقم الجواز": "sample.passport",
    "متلاعب فيه: تزوير محترف: تغيير الميلاد وإعادة حساب أرقام التحقق": "sample.recompute"
  };

  let lang = "ar";

  function t(key, params) {
    const table = dict[lang] || dict.ar;
    let s = table[key];
    if (s == null) s = dict.en[key] != null ? dict.en[key] : key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replace(new RegExp("\\{" + k + "\\}", "g"), String(v));
    return s;
  }

  function applyStatic(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    scope.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    scope.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    scope.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    document.title = t("app.title");
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-lang]").forEach((b) => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function setLang(next) {
    lang = next === "en" ? "en" : "ar";
    try { localStorage.setItem("ramz-lang", lang); } catch (_) {}
    applyStatic();
    return lang;
  }

  function getLang() { return lang; }

  function countryName(code, which) {
    const c = String(code || "").replace(/</g, "");
    if ((which || lang) === "en") return COUNTRY_EN[c] || c;
    return c;
  }

  function levelName(level) { return t("level." + level); }

  function sexName(code) {
    if (code === "M") return t("sex.M");
    if (code === "F") return t("sex.F");
    return t("sex.X");
  }

  function sampleLabel(label) {
    return SAMPLE_KEYS[label] ? t(SAMPLE_KEYS[label]) : label;
  }

  function countryNote(note) {
    if (lang === "ar") return note;
    if (note === "حرف لاتيني وبعده 8 أرقام") return "Latin letter followed by 8 digits";
    return note;
  }

  function checkMessage(c, report) {
    // Arabic comes straight from the engine so no detail is lost.
    if (lang === "ar") return c.message;
    const id = c.id;
    const pass = c.status === "pass";
    const fail = c.status === "fail" || c.status === "read_error";
    if (!pass && !fail && c.status !== "warn") return c.message;
    const suffix = pass ? "" : (c.status === "warn" ? "_warn" : "_fail");
    let key = "checks." + id + suffix;
    let msg = t(key);
    if (msg === key) msg = t("checks." + id);
    if (msg === "checks." + id && !dict[lang]["checks." + id]) return c.message;

    if (id === "LG_AGE") {
      const age = c.found ?? (String(c.message).match(/\((\d+)/) || [])[1] ?? "";
      msg = msg.replace("{age}", String(age).replace(/[^\d]/g, ""));
    }
    if (id === "LG_ISSUER" || id === "LG_NATIONALITY") msg = msg.replace("{code}", c.found || "—");
    if (id === "CT_PASSPORT_FMT") {
      msg = msg.replace("{country}", report.fields.issuer || "");
      msg = msg.replace("{note}", countryNote(c.expected || ""));
    }
    if (id === "LG_NAME") {
      if (pass) msg = t("checks.LG_NAME");
      else if (c.status === "warn") msg = t("checks.LG_NAME_warn");
      else if (!report.fields.surname) msg = t("checks.LG_NAME_fail_empty");
      else msg = t("checks.LG_NAME_fail_chars");
    }
    return msg;
  }

  function summary(report) {
    const fails = report.counts.fail, reads = report.counts.read_error, warns = report.counts.warn;
    if (!fails && !reads) return t("summary.all") + (warns ? " " + t("summary.notes", { n: warns }) : "");
    const parts = [];
    if (fails) parts.push(t("summary.failed", { n: fails }));
    if (reads) parts.push(t("summary.reads", { n: reads }));
    const lead = parts.join(t("summary.join"));
    const first = report.checks.filter((c) => c.status === "fail" || c.status === "read_error").slice(0, 3)
      .map((c) => checkMessage(c, report).replace(/[.。]+$/, "").split(" — ")[0]);
    return lead + t("summary.sep") + first.join(lang === "ar" ? "، " : "; ");
  }

  G.RAMZi18n = { dict, t, applyStatic, setLang, getLang, countryName, levelName, sexName, sampleLabel, checkMessage, summary, COUNTRY_EN };
})(window);
