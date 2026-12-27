// Terms here are for discovery. They do not alter the text of a designation or a citation.
// Group by concept so reviewers can compare scripts without reading the ranker.
const concepts: Record<string, string> = {
  helmet:
    "हेल्मेट हेल्मेट्स शिरस्त्राण हेलमेटस helmt helmate helment helmat helmets हेल्मट हेल्मेटचा ഹെൽമെറ്റ് ഹെല്മെറ്റ് ହେଲମେଟ হেলমেটের ஹெல்மெட்",
  motorcycle:
    "மோட்டார் பைக்கிற்கு பைக் வாகன மோட்டார்சைக்கிள் মোটরসাইকেল মোটরসাইকেলের మోటార్ ಬೈಕ್ బైకు મોટરસાઇકલ મોટરસાઇકલનું ਮੋਟਰਸਾਈਕਲ ਬਾਈਕ ਬਾਇਕ ബൈക്ക് ബൈക് ମୋଟରସାଇକେଲ ବାଇକ motercycle motobike two-wheeler",
  factory: "karkhana karkhane कारखाने कारखाना ഫാക്ടറി কারখানা தொழிற்சாலை",
  ceiling: "সিলিং ছাদের கூரை சீலிங் సీలింగ్ ಸೀಲಿಂಗ್ છત છતનો ਛੱਤ छताचा છતનું സീലിംഗ് ସିଲିଂ",
  fan: "ফ্যান விசிறி மின்விசிறி ఫ్యాన్ ಫ್ಯಾನ್ પંખો ਪੱਖਾ पंखा ഫാൻ ଫ୍ୟାନ ଫ୍ୟାନ୍ पंखे पंखों pankhaa",
  laptop: "ল্যাপটপ லேப்டாப் ల్యాప్టాప్ ಲ್ಯಾಪ್ಟಾಪ್ લેપટોપ ਲੈਪਟਾਪ लॅपटॉप लैपटॉप लैपटाप लैपटॉप्स ലാപ്ടോപ്പ് ലാപ്ടോപ് ଲାପଟପ୍",
  pressure: "প্রেসার ప్రెషరు பிரஷர் പ്രഷർ ପ୍ରେସର ਪ੍ਰੈਸ਼ਰ presher presser presure preshur",
  cooker: "কুকার కూకర్ കുക്കർ କୁକର कुकर kukker coker cookar",
  rice: "चावल bhat bhaat arisi சாதம் ভাত അരി",
  gasket: "गैसकेट गास्केट सील gasketseal gaskit gaskeet",
  gas: "गैस गॅस ગેસ গ্যাস கேஸ் ഗ്യാസ് ଗ୍ୟାସ",
  stove: "चूल्हा चुल्हा चूल्हे चुल्हे chulha choolha চুলা அடுப்பு അടുപ്പ്",
  lpg: "एलपीजी रसोई rasoi cookinggas",
  industrial: "उद्योग उद्योगों audyogik",
  household: "ghar gharelu घर घरेलू घरेलु घरचा ঘরোয়া",
  pipe: "नली पाइप नलिका hose hoses",
  regulator: "रेगुलेटर रेग्युलेटर regulater",
  cylinder: "सिलिन्डर सिलिंडर सिलेंडर",
  purifier: "प्यूरिफायर शुद्धिकरण प्यूरीफायर शोधक purifire purifer",
  ro: "आरओ आरऑर reverseosmosis",
  cooler: "कूलर कुलर kooler કૂલર কুলার കൂളർ",
  air: "हवा वायु hawa hawaai",
  diaper: "डायपर diapers nappies nappy नैपी",
  iron: "इस्त्री istri istree istri इस्तरी",
  bicycle: "साइकिल सायकल cycle cycling সাইকেল சைக்கிள்",
  tyre: "टायर tyre tyres tires tire",
  bag: "बैग backpack bags rucksack ব্যাগ",
  cover: "कवर कव्हर कवरों কভার covers sleeves",
  bulb: "बल्ब बलब ledlamp",
  torch: "टॉर्च टार्च flashlight torchlight",
  keyboard: "कीबोर्ड keyboards",
  inverter: "इन्वर्टर इनवर्टर invertor",
  earphones: "earbuds earbud earphone airbuds इयरफोन ईयरबड्स",
  glass: "कांच काँच शीशा काच",
  steel: "स्टील इस्पात",
  jacket: "जैकेट jackets",
  cable: "cables केबल केबिल",
  mobile: "मोबाइल फोनस smartphone स्मार्टफोन cellphone মোবাইল மொபைல்",
  phone: "फ़ोन फोन handsets फोनचा",
  gloves: "दस्ताने glove",
  tank: "टंकी टैंक tanks",
  solar: "सौर सोलर",
  heater: "हीटर heaters",
  cement: "सीमेंट सिमेंट সিমেন্ট சிமெண்ட் సిమెంట్ ಸಿಮೆಂಟ್ સિમેન્ટ",
  led: "एलईडी",
  electrical: "विद्युत बिजली bijli electric",
  printer: "printing printers print छपाई प्रिंटर அச்சுப்பொறி പ്രിന്റർ প্রিন্টার",
};
export function foldPhrase(value: string) {
  return value
    .replace(/आई\s*एस(?=\s*[-:/]?\s*\d)/g, "IS")
    .replace(/(?:^|\s)(?:आर\s+ओ|r\s*\.\s*o\.?)(?=\s|$)/gi, " ro ")
    .replace(/\bhard[ -]?hat\b/g, "industrial helmet")
    .replace(/\bear[ -]+buds?\b/g, "earbuds")
    .replace(/\b(?:two|2)[- ]?wheelers?\b/g, "motorcycle")
    .replace(/\b(?:piped natural gas)\b/g, "png gas")
    .replace(/\b(?:watt[ -]?hour)\b/g, "kwh");
}
export const equivalents = new Map(
  Object.entries(concepts).flatMap(([key, names]) =>
    names
      .split(" ")
      .map((name) => [name.normalize("NFKC").replace(/[\u200b-\u200d]/g, ""), key] as const),
  ),
);
export function concept(token: string) {
  const direct = equivalents.get(token);
  if (direct) return direct;
  // Strip a Bengali case ending only if the remaining noun is already known.
  if (/^[\u0980-\u09ff]+$/u.test(token)) {
    for (const ending of ["গুলোর", "গুলির", "টির", "ের", "তে", "র"]) {
      if (!token.endsWith(ending)) continue;
      const noun = equivalents.get(token.slice(0, -ending.length));
      if (noun) return noun;
    }
  }
  return undefined;
}
export function conflict(terms: string[], input: string) {
  const has = (word: string) => terms.includes(word);
  return (
    /बारिश होगी|मौसम(?![-\s]*रोधी)|weather (?:forecast|report|today|tomorrow)/.test(input) ||
    (has("helmet") &&
      terms.some((t) =>
        [
          "cricket",
          "क्रिकेट",
          "bicycle",
          "baseball",
          "football",
          "batting",
          "ski",
          "skating",
          "sports",
          "childrens",
          "sport",
        ].includes(t),
      )) ||
    (has("water") && has("bottle") && terms.some((t) => ["plastic", "प्लास्टिक"].includes(t))) ||
    (has("purifier") && has("air")) ||
    (has("ro") && terms.some((t) => ["membrane", "cartridge", "replacement"].includes(t))) ||
    ((has("laptop") || has("notebook")) &&
      terms.some((t) => ["bag", "sleeve", "skin", "case", "cover", "stand"].includes(t))) ||
    (has("gloves") && terms.some((t) => ["motorcycle", "racing", "bike", "boxing"].includes(t))) ||
    /\b(?:(?:user|owner|instruction|service) manual|paper cup|car charger|dog food|credit card bill)\b/.test(
      input,
    )
  );
}
export function constraints(terms: string[]) {
  const facets: Record<string, string[]> = {
    cooker: ["pressure", "rice", "gasket"],
    helmet: [
      "motorcycle",
      "bike",
      "scooter",
      "industrial",
      "factory",
      "construction",
      "fireman",
      "firefighter",
    ],
    cement: ["white", "slag", "masonry", "opc", "fly", "ash", "clay"],
    tyre: ["truck", "car", "motorcycle", "bike", "bicycle"],
    shoe: ["sports", "safety"],
    bottle: ["glass", "plastic", "steel", "copper"],
    ac: ["split", "window"],
    stove: ["png", "lpg", "induction"],
    pipe: ["industrial", "gas", "lpg", "steel", "welded"],
    cooler: ["water", "air"],
    heater: ["tank", "solar", "room", "gas"],
    regulator: ["gas"],
    diaper: [],
    purifier: ["ro"],
    toaster: [],
    gloves: [],
    laptop: [],
    keyboard: ["wireless"],
  };
  // A water-based evaporative air cooler must not turn into a drinking water dispenser.
  return Object.entries(facets).flatMap(([noun, modifiers]) =>
    terms.includes(noun)
      ? [
          noun,
          ...modifiers.filter(
            (t) =>
              terms.includes(t) && !(noun === "cooler" && t === "water" && terms.includes("air")),
          ),
        ]
      : [],
  );
}
