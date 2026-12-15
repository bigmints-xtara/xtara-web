import type { DreamCareerGuideLocale } from '@/types/dream-career-student-guide';

function sentenceCase(value: string) {
  const spaced = value.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const localizedEnumLabels: Record<Exclude<DreamCareerGuideLocale, 'en'>, Record<string, string>> = {
  ml: {
    commonly_expected: 'സാധാരണയായി പ്രതീക്ഷിക്കുന്നത്',
    intern: 'ഇന്റേൺ', trainee: 'ട്രെയിനി', junior: 'ജൂനിയർ', associate: 'അസോസിയേറ്റ്', midLevel: 'മിഡ് ലെവൽ', senior: 'സീനിയർ', lead: 'ലീഡ്', manager: 'മാനേജർ', director: 'ഡയറക്ടർ', independent: 'സ്വതന്ത്രം', varies: 'വ്യത്യാസപ്പെടാം',
    core: 'പ്രധാനപ്പെട്ടത്', helpful: 'സഹായകരം', optional: 'ഐച്ഛികം', important: 'പ്രധാന്യം', useful: 'ഉപകാരപ്രദം',
    diploma: 'ഡിപ്ലോമ', degree: 'ഡിഗ്രി', vocational: 'തൊഴിൽപരിശീലനം', postgraduate: 'ബിരുദാനന്തര പഠനം', portfolio: 'പോർട്ട്ഫോളിയോ', regulated: 'നിയന്ത്രിത പാത', apprenticeship: 'അപ്രന്റിസ്ഷിപ്പ്', other: 'മറ്റൊരു പാത',
    internship: 'ഇന്റേൺഷിപ്പ്', placement: 'പ്ലേസ്‌മെന്റ്', beginner: 'തുടക്കനില', intermediate: 'ഇടത്തരം', advanced: 'ഉന്നതനില', free: 'സൗജന്യം', paid: 'പണമടയ്ക്കണം', required: 'നിർബന്ധം', onePossibleRoute: 'സാധ്യമായ ഒരു പാത',
  },
  hi: {
    commonly_expected: 'आमतौर पर अपेक्षित',
    intern: 'इंटर्न', trainee: 'प्रशिक्षु', junior: 'जूनियर', associate: 'एसोसिएट', midLevel: 'मध्य स्तर', senior: 'सीनियर', lead: 'लीड', manager: 'मैनेजर', director: 'डायरेक्टर', independent: 'स्वतंत्र', varies: 'अलग हो सकता है',
    core: 'मुख्य', helpful: 'सहायक', optional: 'वैकल्पिक', important: 'महत्वपूर्ण', useful: 'उपयोगी',
    diploma: 'डिप्लोमा', degree: 'डिग्री', vocational: 'व्यावसायिक', postgraduate: 'स्नातकोत्तर', portfolio: 'पोर्टफोलियो', regulated: 'नियमित मार्ग', apprenticeship: 'अप्रेंटिसशिप', other: 'अन्य मार्ग',
    internship: 'इंटर्नशिप', placement: 'प्लेसमेंट', beginner: 'शुरुआती', intermediate: 'मध्यम', advanced: 'उन्नत', free: 'मुफ़्त', paid: 'सशुल्क', required: 'ज़रूरी', onePossibleRoute: 'एक संभावित रास्ता',
  },
  ta: {
    commonly_expected: 'பொதுவாக எதிர்பார்க்கப்படுவது',
    intern: 'பயிற்சியாளர்', trainee: 'பயிற்சி நிலை', junior: 'ஜூனியர்', associate: 'அசோசியேட்', midLevel: 'இடைநிலை', senior: 'சீனியர்', lead: 'லீட்', manager: 'மேலாளர்', director: 'இயக்குநர்', independent: 'சுயாதீனம்', varies: 'மாறுபடும்',
    core: 'முக்கியம்', helpful: 'உதவிகரம்', optional: 'விருப்பம்', important: 'முக்கியமானது', useful: 'பயனுள்ளது',
    diploma: 'டிப்ளமா', degree: 'பட்டம்', vocational: 'தொழிற்கல்வி', postgraduate: 'முதுநிலை', portfolio: 'போர்ட்ஃபோலியோ', regulated: 'ஒழுங்குமுறை பாதை', apprenticeship: 'தொழிற்பயிற்சி', other: 'மற்ற பாதை',
    internship: 'பயிற்சி', placement: 'வேலைவாய்ப்பு', beginner: 'தொடக்கநிலை', intermediate: 'இடைநிலை', advanced: 'மேம்பட்ட', free: 'இலவசம்', paid: 'கட்டணம்', required: 'கட்டாயம்', onePossibleRoute: 'ஒரு சாத்தியமான பாதை',
  },
};

export function enumLabel(value: string, locale: DreamCareerGuideLocale) {
  if (locale === 'en') return sentenceCase(value);
  return localizedEnumLabels[locale][value] ?? sentenceCase(value);
}

export function formatGrade(value: string, locale: DreamCareerGuideLocale) {
  const number = value.replace('grade', '');
  if (locale === 'ml') return `ക്ലാസ് ${number}`;
  if (locale === 'hi') return `कक्षा ${number}`;
  if (locale === 'ta') return `வகுப்பு ${number}`;
  return `Grade ${number}`;
}
