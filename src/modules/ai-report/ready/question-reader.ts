/**
 * What plain code reads from a question before the local AI is asked (Ask NexERP on Ollama,
 * plan-ask-nexerp-ollama-2026-12-24 §3): the period, the branch, "top N", "older than N days",
 * cash / credit, the ranking and the chart. A small model gets these wrong too often, so it only
 * chooses the report.
 *
 * Every word must be placed: what is left in `unknown` (an item, a customer, "profit") is a
 * condition the ready-made reports cannot apply, and the ask is refused rather than answered
 * with a figure that silently ignores it.
 */

export type ReadyPeriod =
  | { kind: 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' }
  | { kind: 'fy'; startYear: number; current: boolean }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'last_days'; days: number };

export interface QuestionParts {
  periods: ReadyPeriod[];
  /** Live branch names the question names (empty = every branch it may cover). */
  branches: string[];
  top: number | null;
  /** "over 30 days", "30 days ku mela". */
  olderThanDays: number | null;
  payType: 'CASH' | 'CREDIT' | null;
  /** Cash, card or UPI is named. */
  payModes: boolean;
  rank: 'qty' | 'bills' | null;
  chart: 'bar' | 'line' | null;
  /** Months are compared, or wanted one by one. */
  compare: boolean;
  /** Money still to come or to pay is asked (dues, pending, baaki). */
  dues: boolean;
  /** An area / a state / customers who no longer come is named. */
  area: boolean;
  state: boolean;
  stopped: boolean;
  /** Item groups / categories, days, or weeks one by one: only some reports split by them. */
  group: boolean;
  byDay: boolean;
  /** Which side of the shop is named, by words that cannot mean the other one. */
  bills: boolean;
  purchase: boolean;
  item: boolean;
  customer: boolean;
  supplier: boolean;
  /** A word that says WHAT is asked (sales, stock, dues, …): without one there is no report. */
  hasSubject: boolean;
  /** Words nothing here understands, as typed. */
  unknown: string[];
}

const L = '[\\p{L}\\p{M}]';
/** A pattern between word edges (`\b` does not know Tamil); `~` = any more letters. */
function re(body: string): RegExp {
  return new RegExp(
    `(?<![\\p{L}\\p{M}\\d])(?:${body.replace(/~/g, `${L}*`)})(?![\\p{L}\\p{M}\\d])`,
    'giu',
  );
}

const THIS = 'this|current|indha|intha|inda|indh|inthe|nadappu|இந்த|நடப்பு|இம்';
const LAST = 'last|previous|past|prev|pona|kadantha|kadandha|kadanda|sendra|கடந்த|போன|சென்ற';
const WEEK = 'week|weeks|vaaram|varam|vaara|vaarathu|வார~';
const MONTH =
  'month|months|maasam|masam|maasathuku|maasathukku|maasathil|maasama|maadham|madham|matham|maatham|maasa|maasathu|masathu|மாத~|மாச~';
const YEAR =
  '(?:(?:financial|fiscal|finance|accounting|account|acc|nidhi|நிதி)\\s*)?(?:year|years|varusham|varusam|varudam|varusha|aandu|andu|ஆண்ட~|வருட~|வருஷ~|நிதியாண்ட~|yr)(?:\\s*\\(?(?:financial year|நிதியாண்ட~)\\)?)?';

const MONTHS: readonly string[] = [
  'january|jan|ஜனவரி~',
  'february|feb|பிப்ரவரி~|பெப்ரவரி~',
  'march|mar|மார்ச்~',
  'april|apr|ஏப்ரல்~',
  'may|மே',
  'june|jun|ஜூன்~',
  'july|jul|ஜூலை~',
  'august|aug|ஆகஸ்ட்~|ஆகஸ்டு~',
  'september|sept|sep|செப்டம்பர்~|செப்டம்பரில்',
  'october|oct|அக்டோபர்~|அக்டோபரில்',
  'november|nov|நவம்பர்~|நவம்பரில்',
  'december|dec|டிசம்பர்~|டிசம்பரில்',
];

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  three: 3,
  five: 5,
  ten: 10,
  twenty: 20,
  anju: 5,
  ainthu: 5,
  pathu: 10,
  ஐந்து: 5,
  பத்து: 10,
};

/** Long time words forgiven one wrong, missing or extra letter ("yesterdy", "novmber"). */
const TIME_SPELLINGS = [
  'yesterday',
  'january',
  'february',
  'september',
  'october',
  'november',
  'december',
  'financial',
  'varusham',
  'kadantha',
];

const SUBJECT = re(
  'sale|sales|sold|sell|selling|seller|sellers|bill|bills|billing|billed|invoice|invoices|turnover|revenue|' +
    'vikri|virpanai|vitha|vithathu|vithadhu|vithom|vithuchu|vikkudhu|vikkuthu|vikkira|vikkura|vikara|viththa|vittha|vittom|vikkira|vikura|viyabaram|yaavaram|yavaram|viyaavaram|viyaparam|vyabaram|' +
    'item|items|saamaan|saaman|saman|product|products|porul~|sarakku|saraku|customer|customers|supplier|suppliers|vendor|vendors|party|parties|' +
    'vaadikkaiyalar~|vadikkaiyalar~|vaadikaiyalar~|buyer|buyers|buying|bought|buy|purchase|purchases|purchased|purchasing|' +
    'kolmudhal|vaangina|vaanginom|vanginom|vaangirukom|vaangirukkom|vaangi|vangi|vaanguran|vaangara|vangina|vaangiya|vangiya|vaangara|vangura|vaanguna|vangunom|vaangunom|' +
    'stock|stocks|inventory|iruppu|return|returns|returned|thiruppi|thirumba|' +
    'reorder|minimum|negative|minus|due|dues|outstanding|pending|owe|owes|owed|baaki|baki|paaki|bakki|nilu~|kadan|balance|receivable|payable|' +
    'receipt|receipts|received|receive|payment|payments|paid|pay|collection|collections|collect|collected|vasool|' +
    'cash|rokkam|rokka|card|upi|gpay|phonepe|money|panam|kaasu|vandhuchu|vandhuchi|vanthuchi|vandichu|vandhadhu|vanthathu|vanthuchu|vandhurukku|vandhirukku|' +
    'விற்~|வித்~|விக்~|சேல்ஸ்~|வியாபார~|பில்~|பொருள்~|பொருட்~|ஐட்டம்~|அயிட்டம்~|சரக்கு~|வாடிக்கை~|கஸ்டமர்~|சப்ளை~|சப்ளைய~|சப்லைய~|சப்ளாய~|விநியோக~|வழங்குந~|கொள்முதல்~|பேமெண்ட்~|வவுச்சர்~|பர்சேஸ்~|வாங்கி~|வாங்கு~|' +
    'இருப்பு~|ஸ்டாக்~|திரும்ப~|திருப்ப~|ரிட்டர்ன்~|நிலுவை~|பாக்கி~|கடன்~|டியூ~|ரசீது~|வரவு~|வசூல்~|செலுத்த~|கட்ட~|ரொக்க~|கேஷ்~|காசு~|பணம்~|பணமா|பணத்~|கார்டு~|யுபிஐ~|யூபிஐ~|மைனஸ்~|எதிர்மறை~|தர~|மறுஆர்டர்~',
);

/** Words that carry no condition: question words, grammar, "show", "wise", "total". */
const FILLER = re(
  'a|n|an|the|da|goods|trend|monthwise|datewise|daywise|weekwise|of|in|on|at|by|for|to|from|and|or|with|our|we|us|i|me|my|you|your|is|are|was|were|be|do|did|does|have|has|had|not|yet|still|it|its|that|this|these|those|them|they|their|' +
    's|t|re|ve|what|which|who|whom|whose|how|much|many|when|where|show|shows|showing|shown|give|given|list|lists|get|tell|see|display|find|let|need|want|please|pls|kindly|can|could|would|' +
    'total|totals|overall|sum|all|full|each|every|per|wise|split|between|versus|vs|compare|compared|comparison|than|against|breakup|breakdown|summary|report|reports|details|detail|data|numbers|number|figures|count|no|nos|' +
    "value|values|worth|amount|amounts|price|rs|rupees|top|best|highest|most|more|max|maximum|largest|biggest|fast|moving|first|limit|only|just|also|instead|same|now|currently|current|present|so|far|till|until|as|date|date's|during|within|over|above|older|old|below|under|less|level|zero|out|up|down|" +
    'made|make|done|happened|went|go|going|come|came|coming|stopped|stop|stopping|lost|inactive|any|there|times|time|qty|quantity|quantities|pieces|pcs|rank|ranked|order|state|states|area|areas|city|cities|town|group|groups|category|categories|branch|branches|branchwise|shop|shops|store|stores|company|business|mode|modes|type|' +
    'bar|line|pie|chart|graph|table|month|monthly|months|day|days|daily|week|weekly|year|yearly|period|register|entries|entry|vouchers|voucher|posted|net|gross|gst|tax|incl|including|include|without|' +
    'y?e[vw]+[aou]?l+[ao]+[vw]*u?|evlo|evvalavu|evalavu|evolo|evlow|evlavu|yevlo|yevalavu|ethana|ethanai|eththanai|etthana|yethana|yaar|yar|yaaru|yaru|yaarellam|enna|ena|yenna|edhu|ethu|yedhu|endha|entha|engge|enga|engal|engaluku|engalukku|namma|nama|nammalukku|namaku|namakku|naama|nama|naan|avanga|avangaloda|' +
    'la|le|il|ku|kku|ka|kitta|kita|kitte|oda|odaya|um|ah|a|aa|thaan|than|dhan|dhaan|illa|illai|ellam|ellaam|ella|ellaa|mothama|motham|mottha|mothamaa|moththam|serthu|sethu|thaniya|thani|vaari|vaariya|vaariyaga|variya|vaariyaa|' +
    'irukku|iruku|iruka|irukka|irukkanga|irukanga|irukkaanga|irukkum|irukuthu|aachu|achu|aagi|agi|aana|aagirukku|aayiduchu|aagum|pannom|panom|pannirukom|pannirukkom|pannina|potta|pottom|potrom|potom|pottirukkom|pottirukom|podra|poduchu|vandha|vantha|vanthurukku|varanum|vara|varala|varuthu|pochu|poi|kudukkanum|kudukanum|kodukkanum|tharanum|thara|tharala|kuduthom|kudutha|koduthom|kattanum|kattala|kattinom|' +
    'kaattu|kaatu|kattu|kaami|kaatavum|kaattunga|kaatunga|sollu|solu|sollunga|solunga|sollungo|venum|vendum|vena|paaru|paakanum|pakanum|paakka|thevai|adhigama|adhigam|athigama|athigam|adhikam|jaasthi|jasthi|jaasti|jasti|kammi|kammiya|kuraiva|koranja|kuranja|mela|meela|keela|keezha|kizha|niruthitanga|niruthittanga|niruthina|nirutti|niruththi|varradhu|varathu|varaadha|varatha|varama|per|peru|pere|rate|alavu|madhippu|mathippu|kanakku|vivaram|pattiyal|maattum|mattum|adhe|athe|inga|ippo|ippa|ipo|ippodhu|ippothu|ippave|vera|kooda|' +
    'nalla|romba|konjam|sari|oru|rendu|vitutu|vittu|vechu|vachu|kulla|ulla|closing|raised|through|via|got|main|locality|localities|brings|bring|mothham|mothamum|irukaanga|irukaangala|panni|pannu|pannunga|epdi|eppadi|edhachum|edhavadhu|ethavathu|nikkira|nikudhu|potrukom|potrukkom|potrukku|potturukom|financial|fiscal|naal|naala|naalaa|romba|kudu|kudunga|kodu|kodunga|kuduthavanga|kudutha|kudukura|tharanum|tharavendiya|kaamikka|kaami|kaaminga|vaanga|vaangala|vaangalai|varaadha|varaatha|varalai|yethana|ethanaiya|yaarukku|yaruku|yaarku|yaarukitta|namakitta|enakku|enaku|mudinja|mudincha|podunga|poda|irundha|irunthuchu|iruntha|varaikum|varaikkum|varai|irundhu|irunthu|' +
    'எவ்வளவு~|எவ்ளோ|எவ்ளவு|எவ்வளோ|எம்புட்டு|எத்தன~|எந்தெந்த|என்னென்ன|யார்யார்|எப்படி|ஊர்~|ஏதாவது|லிஸ்ட்~|பண்ண~|எவங்க|எத்தனை|எவை|எது|எந்த|என்ன|யார்|யாரு|யார~|எங்கள்|எங்களுக்கு|நமது|நமக்கு|நாம|நம்மகிட்ட|நம்மிடம்|நம்மளோட|எனக்கு|என்|நாம்|நம்ம|நம்|நான்|அவர்~|மொத்த~|முழு|அனைத்து|எல்லா~|ஒவ்வொரு|வாரியாக|வாரியான|வாரி|வாரியா|காட்டு~|காண்பி~|சொல்~|சொல்லு~|கொடு~|குடு~|தாங்க|போடு~|பாரு|பார்க்க~|தேவை|வேண்டும்|பட்டியல்~|அதிகம்|அதிக|அதிகமாக|அதிகமா|அதிகமான|ஜாஸ்தி~|நிறைய|ரொம்ப|கம்மி~|குறைவாக|குறைவான|குறைந்த|குறைவு|கீழ்|கீழ|கீழே|மேல்|மேல|மேலே|தாண்டி~|பழைய|மேலான|மேற்பட்ட|மேலாக|உள்ள|உள்ளது|உள்ளன|உள்ளவை|உள்ளார்கள்|இருக்கு~|இருக்க~|இருந்து|இல்லை|ஆன|ஆனது|ஆகி~|ஆச்சு|ஆகுது|ஆயிருக்கு|ஆயிடுச்சு|ஆகியிருக்கு~|போச்சு|தொகை~|மதிப்பு~|அளவு~|விவர~|அறிக்கை~|எண்ணிக்கை~|முதல்|சிறந்த|டாப்|வர~|வந்த~|தற்போது~|தற்போதைய|இப்போது~|இப்ப|மட்டும்|மட்டும|மட்டுமே|அதே|மற்றும்|உம்|குழு~|பகுதி~|ஏரியா~|மாநில~|கிளை~|கடை~|நிறுத்தி~|நிறுத்திய~|போட்ட~|போடப்பட்ட~|செய்த~|செய்து~|நடந்த|வைக்க~|கொடுக்க~|தந்த|பெற்ற~|பெறப்பட்ட~|பெறப்~|ஒப்பிடு~|ஒப்பீடு~|அடிப்படையில்|பேர்|பேரு|பெயர்~|நபர்~|ஒரு|வகை~|முறை~|மூலம்|வழியாக|நமக்குத்|தர|வேண்டிய~|இதுவரை|ஆகும்',
);

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA.slice(1) === restB.slice(1) ||
    restA === restB.slice(1) ||
    restA.slice(1) === restB ||
    // two letters swapped
    (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
  );
}

/** Long subject words forgiven one letter too ("suplier", "purchse"); short ones are too close to item names. */
const SUBJECT_SPELLINGS = [
  'customer',
  'customers',
  'supplier',
  'suppliers',
  'purchase',
  'purchases',
  'outstanding',
  'negative',
  'receipt',
  'receipts',
  'payments',
  'returns',
  'reorder',
  'pending',
  'collection',
];

/** Words of a branch name that do not tell branches apart. */
const BRANCH_COMMON = new Set(['branch', 'shop', 'store', 'office', 'the', 'and', 'main']);
/** Spoken forms of a place → the word in the branch name. */
const PLACE_ALIASES: ReadonlyArray<[RegExp, string]> = [
  [re('cbe|kovai|coimbator|coimbatour|coimbathur|கோவை~|கோயம்புத்தூ~|கோயமுத்தூ~'), 'coimbatore'],
  [re('ho|headoffice|hed office|ஹெட்\\s*ஆபீ~|ஹெட்\\s*ஆபி~|தலைமை\\s*அலுவல~'), 'head office'],
  [re('chn|சென்னை~'), 'chennai'],
  [re('மதுரை~'), 'madurai'],
  [re('சேலம்|சேலத்~'), 'salem'],
  [re('திருச்சி~'), 'trichy'],
];

const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}]+\d*|\d+/gu) ?? [];

/** The branches a question names, and the question without those words. */
function takeBranches(text: string, branchNames: readonly string[]): [string, string[]] {
  let s = text;
  for (const [pattern, place] of PLACE_ALIASES) {
    // Only when a branch carries that place: otherwise the word stays and is refused as unknown.
    if (branchNames.some((b) => b.toLowerCase().includes(place)))
      s = s.replace(pattern, ` ${place} `);
  }
  const found = new Set<string>();
  // The whole name first ("Head Office"), the longest first.
  for (const name of [...branchNames].sort((a, b) => b.length - a.length)) {
    const n = name.trim().toLowerCase();
    if (n && s.includes(n)) {
      found.add(name);
      s = s.split(n).join(' ');
    }
  }
  const byWord = new Map<string, string[]>();
  for (const name of branchNames) {
    for (const w of new Set(words(name))) {
      if (w.length < 4 || /^\d/.test(w) || BRANCH_COMMON.has(w)) continue;
      byWord.set(w, [...(byWord.get(w) ?? []), name]);
    }
  }
  for (const [w, names] of byWord) {
    // A word every branch carries (the company's name) picks none of them.
    if (branchNames.length > 1 && names.length === branchNames.length) continue;
    const hit = re(`${w}(?:la|le|il|ku|kku|yil|s)?`);
    if (hit.test(s)) {
      names.forEach((n) => found.add(n));
      hit.lastIndex = 0;
      s = s.replace(hit, ' ');
    }
  }
  return [s, branchNames.filter((b) => found.has(b))];
}

/** The start year of the financial year (April to March) a day is in. */
export function fyStartYear(todayIso: string): number {
  const [y, m] = todayIso.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}

export function readQuestion(
  question: string,
  todayIso: string,
  branchNames: readonly string[],
): QuestionParts {
  let s = ` ${question.normalize('NFC').toLowerCase().replace(/[’‘`]/g, "'")} `;
  s = s.replace(
    /[a-z]{6,}/g,
    (w) => [...TIME_SPELLINGS, ...SUBJECT_SPELLINGS].find((t) => withinOneEdit(w, t)) ?? w,
  );
  let branches: string[];
  [s, branches] = takeBranches(s, branchNames);

  const take = (pattern: RegExp, use: (m: RegExpMatchArray) => void): void => {
    for (const m of s.matchAll(pattern)) use(m);
    s = s.replace(pattern, ' ');
  };
  const [year, month] = todayIso.split('-').map(Number);
  const fy = fyStartYear(todayIso);
  const periods: ReadyPeriod[] = [];
  const add = (p: ReadyPeriod): void => {
    if (!periods.some((q) => JSON.stringify(q) === JSON.stringify(p))) periods.push(p);
  };

  let olderThanDays: number | null = null;
  const DAYS = 'days?|naal|nal|naatkal|naalu|naalaa|naala|நாள்~|நாளு~|நாளா~|நாளை~|நாட்~';
  take(re(`(?:${LAST})\\s*(\\d{1,3})\\s*(?:${DAYS})`), (m) =>
    add({ kind: 'last_days', days: Number(m[1]) }),
  );
  take(re(`(\\d{1,3})\\s*(?:${DAYS})`), (m) => (olderThanDays = Number(m[1])));

  take(re('(20\\d\\d)\\s*-\\s*(?:20)?(\\d\\d)'), (m) => {
    const start = Number(m[1]);
    if ((start + 1) % 100 === Number(m[2]))
      add({ kind: 'fy', startYear: start, current: start === fy });
  });
  take(re(`(?:${LAST})\\s*(?:${YEAR})`), () =>
    add({ kind: 'fy', startYear: fy - 1, current: false }),
  );
  take(re(`(?:${THIS}|the)\\s*(?:${YEAR})`), () =>
    add({ kind: 'fy', startYear: fy, current: true }),
  );
  take(re(`(?:${THIS})\\s*(?:${MONTH})`), () => add({ kind: 'this_month' }));
  take(re(`(?:${LAST})\\s*(?:${MONTH})`), () => add({ kind: 'last_month' }));
  take(re(`(?:${THIS})\\s*(?:${WEEK})`), () => add({ kind: 'this_week' }));
  take(re(`(?:${LAST})\\s*(?:${WEEK})`), () => add({ kind: 'last_week' }));
  take(
    re(
      "today|todays|today's|innaiku|innaikku|innikku|inniku|inaiku|inaikku|innaki|innaikki|indru|inru|இன்று|இன்றைய|இன்றைக்கு|இன்னைக்கு|இன்னிக்கு",
    ),
    () => add({ kind: 'today' }),
  );
  take(
    re(
      "yesterday|yesterdays|yesterday's|nethu|neththu|nethu|nethiku|nethikku|nettru|netru|netrru|nettu|நேற்று|நேற்றைய|நேத்து",
    ),
    () => add({ kind: 'yesterday' }),
  );
  MONTHS.forEach((names, i) =>
    take(re(`(?:${names})(?:la|le|il)?(?:\\s*(?:${MONTH}))?(?:\\s*,?\\s*(20\\d\\d))?`), (m) => {
      // No year: the latest such month that has begun.
      const y = m[1] ? Number(m[1]) : i + 1 <= month ? year : year - 1;
      add({ kind: 'month', year: y, month: i + 1 });
    }),
  );

  let top: number | null = null;
  const NUM = `\\d{1,3}|${Object.keys(NUMBER_WORDS).join('|')}`;
  const toNumber = (t: string): number => NUMBER_WORDS[t] ?? Number(t);
  const setTop = (m: RegExpMatchArray): void => {
    const n = toNumber(m[1]);
    if (n > 0) top = n;
  };
  take(re(`(?:top|first|best|limit|mudhal|muthal|முதல்|டாப்)\\s*(${NUM})`), setTop);
  take(
    re(
      `(${NUM})(?=\\s*(?:items?|products?|customers?|buyers?|suppliers?|vendors?|sollu~|kaattu~|kaatu~|part(?:y|ies)|areas?|states?|porul~|sarakku|peru?|பொருள்~|பொருட்~|வாடிக்கை~|சப்ளைய~|பேர்|பேரு|நபர்~))`,
    ),
    setTop,
  );

  const has = (body: string): boolean => re(body).test(s);
  const credit = has('credit|kadan|கடன்~');
  const cash = has('cash|rokkam|rokka|ரொக்க~|கேஷ்~');
  const rank = has(
    'max(?:imum)? times|bill count|no of bills|number of bills|most bills|(?:evlo|ethana|ethanai)\\s*bill',
  )
    ? 'bills'
    : has('qty|quantity|quantities|pieces|pcs|alavu|அளவு|அளவில்')
      ? 'qty'
      : null;
  const compare =
    has('monthwise|vs|versus|compare|compared|comparison|ஒப்பிடு~|ஒப்பீடு~') ||
    has(
      `(?:${MONTH})\\s*(?:wise|vaari|vaariya|by|vaariyaga|வாரியாக|வாரியான)|monthly|every month|each month|by month`,
    );
  const dues = has(
    'dues?|outstanding|pending|owes?|owed|balance|baaki|baki|paaki|bakki|நிலுவை~|பாக்கி~',
  );
  const area = has('areas?|areawise|localit(?:y|ies)|பகுதி~|ஏரியா~');
  const state = has('states?|statewise|மாநில~');
  const stopped = has(
    'stop|stopped|stopping|lost|inactive|varaadha|varaatha|varadha|varatha|varala|varalai|niruthi~|nirutti~|வராத~|வரல~|நிறுத்தி~',
  );
  const group = has('groups?|categor(?:y|ies)|குழு~|வகை~|பிரிவு~');
  const byDay = has(
    '(?:day|date|week)\\s*(?:wise|by day|by week|vaari~|வாரி~)|daywise|datewise|weekwise|daily|weekly|each day|every day|by (?:day|date|week)|dhinam~|தினசரி|நாள்\\s*வாரி~',
  );
  const bills = has('bills?|பில்~');
  const purchase = has('purchases?|purchased|purchasing|kolmudhal|kolmuthal|கொள்முதல்~|பர்சேஸ்~');
  const item = has(
    'items?|products?|porul~|sarakku|saraku|saamaan|பொருள்~|பொருட்~|சரக்கு~|ஐட்டம்~',
  );
  const customer = has('customers?|buyers?|va+dikkaiyalar~|வாடிக்கை~|கஸ்டமர்~');
  const supplier = has('suppliers?|vendors?|சப்ளை~|சப்லைய~|சப்ளாய~|விநியோக~|வழங்குந~');
  const chart = has('line') ? 'line' : has('bar') ? 'bar' : null;
  const payModes = has('cash|card|upi|gpay|phonepe|ரொக்க~|கேஷ்~|கார்டு~|யுபிஐ~');
  const hasSubject = s.search(SUBJECT) >= 0;
  s = s.replace(re('credit'), ' ').replace(SUBJECT, ' ').replace(FILLER, ' ');
  return {
    periods,
    branches,
    top,
    olderThanDays,
    payType: credit ? 'CREDIT' : cash ? 'CASH' : null,
    payModes,
    rank,
    chart,
    compare,
    dues,
    area,
    state,
    stopped,
    group,
    byDay,
    bills,
    purchase,
    item,
    customer,
    supplier,
    hasSubject,
    unknown: [...new Set(words(s))],
  };
}
