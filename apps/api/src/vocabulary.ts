import { concept, foldPhrase } from "./language.js";
import { normal } from "./catalogue.js";
export const encoderId =
  "Xenova/multilingual-e5-small@761b726dd34fb83930e26aab4e9ac3899aa1fa78/int8-v1";
const functional = new Set(
  "कृपया कितने कहाँ क्या भारतीय सम्बन्धित बारे give tell could please about regarding use where which do what should will device devices product products equipment certification compulsory mandatory certificate registration license requirement licence qco apply required प्रमाणन अनिवार्य पंजीकरण i a an the for in my need we from is indian standards standard bis find show me of to does it has have can you how kya hai ka ki ko ke liye chahiye mujhe wala konsi konsa kaun sa बताइए बताएं का के की है को क्या लिए से पर कौन मानक मुझे चाहिए वाला हैं और".split(
    " ",
  ),
);
const lexicon: Record<string, string> = {
  हेलमेट: "helmet",
  helmets: "helmet",
  helmat: "helmet",
  helment: "helmet",
  helmetts: "helmet",
  belmet: "helmet",
  मोटरसाइकल: "motorcycle",
  motorcycle: "motorcycle",
  मोटरसाइकिल: "motorcycle",
  मोटरबाइक: "motorcycle",
  दोपहिया: "motorcycle",
  bikes: "bike",
  बाइक: "bike",
  scooty: "scooter",
  स्कूटर: "scooter",
  सुरक्षा: "safety",
  औद्योगिक: "industrial",
  पंखे: "fan",
  पंखा: "fan",
  pankhe: "fan",
  pankha: "fan",
  छत: "ceiling",
  chat: "ceiling",
  chhat: "ceiling",
  प्रेशर: "pressure",
  प्रेशरकुकर: "pressure cooker",
  presure: "pressure",
  preasure: "pressure",
  कुकर: "cooker",
  कूकर: "cooker",
  kukar: "cooker",
  kukarh: "cooker",
  मोबाइल: "mobile",
  फोन: "phone",
  mobiles: "mobile",
  phones: "phone",
  सीमेंट: "cement",
  sement: "cement",
  बोतल: "bottle",
  botal: "bottle",
  पानी: "water",
  pani: "water",
  গ্যাস: "gas",
  হেলমেট: "helmet",
  বাইক: "bike",
  পানির: "water",
  বোতল: "bottle",
  প্রেশার: "pressure",
  কুকার: "cooker",
  তালা: "lock",
  পাখা: "fan",
  মোবাইল: "mobile",
  ফোন: "phone",
  மின்விசிறி: "fan",
  தலைக்கவசம்: "helmet",
  இருசக்கர: "motorcycle",
  குக்கர்: "cooker",
  பிரஷர்: "pressure",
  மடிக்கணினி: "laptop",
  హెల్మెట్: "helmet",
  బైక్: "bike",
  ఫ్యాన్: "fan",
  కుక్కర్: "cooker",
  ప్రెషర్: "pressure",
  ಹೆಲ್ಮೆಟ್: "helmet",
  ದ್ವಿಚಕ್ರ: "motorcycle",
  ಕುಕ್ಕರ್: "cooker",
  ಪ್ರೆಶರ್: "pressure",
  પ્રેશર: "pressure",
  કૂકર: "cooker",
  હેલ્મેટ: "helmet",
  બાઇક: "bike",
  ਦੁਚਾਕੀ: "motorcycle",
  ਪ੍ਰੈਸ਼ਰ: "pressure",
  ਕੁੱਕਰ: "cooker",
  ਹੈਲਮੇਟ: "helmet",
  ਬਾਈਕ: "bike",
  दुचाकी: "motorcycle",
  पंख्याचा: "fan",
  शिरस्त्राण: "helmet",
  ದೂರವಾಣಿ: "phone",
  प्रेशरकूकर: "pressure cooker",
  सिर: "head",
  पंखों: "fan",
  bottles: "bottle",
  fans: "fan",
  speakers: "speaker",
  shoes: "shoe",
  tyres: "tyre",
  laptops: "laptop",
  cookers: "cooker",
};
export function tokens(text: string) {
  return [
    ...new Set(
      (foldPhrase(normal(text)).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
        .filter((t) => !functional.has(t) && t.length > 1)
        .flatMap((t) => (concept(t) ?? (Object.hasOwn(lexicon, t) ? lexicon[t]! : t)).split(" ")),
    ),
  ];
}
export function scrub(text: string) {
  return text
    .replace(/\S+@\S+|\S*https?:\S*|\b\d[\d -]{5,}\b/gi, " ")
    .replace(/[<>|]/g, " ")
    .trim()
    .slice(0, 400);
}
