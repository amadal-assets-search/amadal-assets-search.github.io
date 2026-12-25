/** Places, camera modifiers and small closed word lists used by the planner. */
export const PLACES: [string, string[]][] = [
  ['Morocco', ['المغرب', 'مغرب', 'للمغرب', 'المملكه', 'maroc', 'morocco', 'lmaghrib', 'maghrib', 'lmghrib', 'mghrib', 'maghreb', 'المغربي', 'المغربيه', 'مغربي', 'مغربيه', 'moroccan', 'marocain', 'marocaine']],
  ['Agadir', ['اكادير', 'agadir']], ['Marrakech', ['مراكش', 'marrakech', 'marrakesh', 'merrakch']], ['Casablanca', ['الدار البيضاء', 'كازا', 'كازابلانكا', 'casablanca', 'casa']],
  ['Rabat', ['الرباط', 'rabat']], ['Tunis', ['tunis', 'تونس العاصمه', 'مدينه تونس']], ['Fes', ['فاس', 'fes', 'fez']], ['Tangier', ['طنجه', 'tanger', 'tangier', 'tanja']], ['Chefchaouen', ['شفشاون', 'الشاون', 'chefchaouen', 'chaouen']],
  ['Essaouira', ['الصويره', 'essaouira']], ['Meknes', ['مكناس', 'meknes']], ['Ouarzazate', ['ورزازات', 'ouarzazate']], ['Merzouga', ['مرزوكه', 'merzouga']], ['Taghazout', ['تغازوت', 'taghazout']],
  ['Tetouan', ['تطوان', 'tetouan']], ['Oujda', ['وجده', 'oujda']], ['Laayoune', ['العيون', 'laayoune']], ['Dakhla', ['الداخله', 'dakhla']], ['Taroudant', ['تارودانت', 'taroudant']],
  ['Atlas Mountains', ['الاطلس', 'atlas']], ['Paris', ['باريس', 'باريز', 'paris']], ['Istanbul', ['اسطنبول', 'istanbul']], ['Dubai', ['دبي', 'dubai']], ['Mecca', ['مكه', 'mecca', 'mecque', 'makkah']],
  ['Spain', ['اسبانيا', 'espagne', 'spain', 'sbanya']], ['France', ['فرنسا', 'france', 'fransa']], ['Canada', ['كندا', 'canada']], ['Turkey', ['تركيا', 'turquie', 'turkey']], ['Egypt', ['مصر', 'egypte', 'egypt']],
];

export const MODIFIERS: [string, string, string[]][] = [
  ['aerial', 'aerial', ['درون', 'الدرون', 'بالدرون', 'drone', 'aerial', 'aerien', 'aerienne', 'vue aerienne', 'dron']],
  ['timelapse', 'timelapse', ['timelapse', 'time lapse', 'hyperlapse', 'تايم لابس', 'تايملابس']],
  ['slow motion', 'slow motion', ['slow motion', 'slowmo', 'ralenti', 'سلوموشن', 'سلو موشن']],
  ['close up', 'close up', ['close up', 'closeup', 'gros plan', 'لقطه قريبه', 'macro']],
  ['vertical', 'vertical', ['vertical', 'verticale', 'عمودي']],
  ['green screen', 'green screen', ['green screen', 'fond vert', 'chroma', 'كروما']],
];

const NEG_WORDS = ['لا', 'لم', 'لن', 'ليس', 'ليست', 'بلا', 'بدون', 'ما', 'مش', 'ماشي', 'not', 'no', 'without', 'never', 'sans', 'jamais', 'aucun', 'aucune', 'bla', 'bila', 'machi', "don't", "didn't", "doesn't", "won't", "can't", "couldn't", "wasn't", "isn't", "haven't", "hasn't", 'ne', "n'ai", "n'a", "n'est", "n'avait"];
export const NEG = new Set(NEG_WORDS);
/** ماسافرتش · ما سافرتش · masafertch */
export const negatedVerb = (w: string) => /^(?:و|ف)?ما?.{2,}ش$/.test(w) && w.length > 4 || /^ma.{3,}(?:ch|sh|x)$/.test(w);

/** Ideas that look different from place to place. A notebook in Morocco is just a notebook, so other ideas are asked for without the place. */
export const PLACED = new Set('travel_depart travel_arrive homecoming road_trip train car sea mountains desert sunrise night city medina mosque ramadan eid moroccan_food mint_tea handicraft wedding amazigh football agriculture drought rain heat hospital school property_price house_buying construction rent hotel history nature crowd family kids passport'.split(' '));
/** When both ideas are in one sentence, the first already says what the second means there. */
export const OUTRANKS: Record<string, string[]> = {
  cost_income: ['success', 'money', 'no_money'],
  homecoming: ['travel_depart', 'travel_arrive', 'home'], travel_arrive: ['travel_depart'], property_price: ['home', 'house_buying', 'inflation', 'shopping'], mortgage: ['home', 'debt', 'house_buying'],
};
/** What a ruled-out idea takes with it: someone who did not travel should not be offered an airport arrival either. */
export const KIN: Record<string, string[]> = { travel_depart: ['travel_arrive', 'homecoming', 'hotel', 'passport', 'road_trip'], home: ['homecoming'], money: ['salary'] };
/** Two everyday ideas that mean something specific together: "prix" + "maison" is housing cost, not a supermarket and a sofa. */
export const TOGETHER: [string[], string[], string][] = [[['inflation'], ['home', 'house_buying'], 'property_price'], [['debt'], ['house_buying'], 'mortgage']];

export const STOP = new Set(['اليوم', 'واليوم', 'ليوم', 'دابا', 'today', "aujourd'hui", 'من', 'في', 'على', 'الى', 'عن', 'مع', 'هاد', 'هذا', 'هذه', 'هدا', 'ديال', 'ديالي', 'اللي', 'لي', 'ليا', 'ليك', 'علينا', 'ليه', 'بعد', 'قبل', 'واحد', 'شي', 'كل', 'كان', 'كانت', 'كنت', 'ف', 'و', 'ب', 'ل', 'هو', 'هي', 'انا', 'حنا', 'راه', 'باش', 'ملي', 'غير', 'بزاف', 'يوم', 'ايام', 'بجانب', 'حدا', 'حتي', 'ولا', 'او',
  'the', 'a', 'an', 'of', 'for', 'in', 'on', 'and', 'with', 'to', 'my', 'some', 'is', 'it', 'at', 'by', 'from', 'this', 'that', 'his', 'her', 'he', 'she', 'you', 'we', 'they', 'i', 'be', 'was', 'were', 'are', 'your', 'our', 'their', 'as', 'or', 'but', 'so', 'when', 'after', 'before', 'days', 'day', 'right', 'what',
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'et', 'en', 'dans', 'sur', 'pour', 'avec', 'chez', 'au', 'aux', 'mon', 'ma', 'mes', 'son', 'sa', 'ses', 'ce', 'cette', 'est', 'a', 'ai', 'il', 'elle', 'je', 'tu', 'on', 'nous', 'que', 'qui', 'me', 'ne', 'pas', 'plus', 'apres', 'avant', 'jours', 'jour',
  'dyal', 'li', 'lia', 'had', 'f', 'w', 'b', 'bach', 'wa7d', 'rah', 'mn', 'men', 'fi', '3la', 'bzaf']);

/** Words that only turn up when someone is speaking a sentence, never in a name or a keyword search. */
export const SPEECH = new Set(['i', 'my', 'me', 'we', 'our', 'you', 'your', 'he', 'she', 'his', 'her', 'they', 'their', 'it', 'is', 'was', 'were', 'are', 'am', 'be', 'when', 'after', 'before', 'how', 'why', 'what', 'and', 'but', "i'm", "it's",
  'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'mon', 'ma', 'mes', 'ton', 'ses', 'est', 'ai', 'suis', 'sont', 'qui', 'que', 'chez', 'quand', 'comment', 'pourquoi', 'et', 'mais', 'ne', 'pas',
  'men', 'mn', 'bach', 'rah', 'wa7d', '3la', 'bghit', 'kan', 'hna', 'ana', 'انا', 'حنا', 'كنت', 'كان', 'كانت', 'راه', 'باش', 'ملي', 'كيفاش', 'علاش', 'فاش', 'شحال', 'اللي', 'ليا', 'ليك', 'علينا', 'ديالي', 'بزاف', 'هاد']);
/** Broad nouns that can be dropped to find more, as long as the subject stays. */
export const BROAD = new Set('village town street place people building landscape scenery scene area region site background texture view photo photos picture pictures image images video videos footage clip clips old new beautiful big small best free hd 4k'.split(' '));

export const DAY_WORDS = new Set(['يوم', 'ايام', 'نهار', 'days', 'day', 'jours', 'jour', 'youm', 'nhar', 'yom', 'ليله', 'weeks', 'months', 'شهر', 'شهور', 'اسبوع', 'mois', 'semaines', 'عام', 'سنه', 'years', 'ans']);
export const STYLES: Record<string, string> = { cinematic: 'cinematic', documentary: 'documentary', minimal: 'minimal', medical: 'medical', corporate: 'corporate', flat: 'flat', '3d': '3d render' };
