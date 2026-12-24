/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Broadcast Studio Video Guide Catalog & Firestore Persistence Service
 * Strictly uses GCP (default) Firestore database (publicGuides/broadcast_studio_v1)
 * with localStorage TTL caching to minimize reads and zero video egress via YouTube embeds.
 */

import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import {
  BroadcastGuideConfig,
  BroadcastGuideFormatConfig,
  BroadcastGuideFormatKey,
  OpenBroadcastGuideDetail,
} from '../types/broadcastGuide';
import { SUPPORTED_INDIAN_LANGUAGES, SupportedIndianLanguage } from '../types/youtube';
import { sanitizeFirestore } from '../utils/sanitizeFirestore';

export const BROADCAST_GUIDE_DOC_ID = 'broadcast_studio_v1';
export const BROADCAST_GUIDE_COLLECTION = 'publicGuides';
export const OPEN_BROADCAST_GUIDE_EVENT = 'newspress_open_broadcast_guide';
export const BROADCAST_GUIDE_UPDATED_EVENT = 'newspress_broadcast_guide_updated';

const CACHE_KEY = 'newspress_broadcast_guide_cache_v1';
const CACHE_TTL_MS = 10 * 60 * 1000;
const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Default end-to-end Broadcast Studio walkthrough (both 16:9 landscape and 9:16 vertical short).
 * UI labels and captions are strictly English; Telugu is the primary narration language with
 * dubbed scripts across pan-Indian languages.
 */
export const DEFAULT_BROADCAST_GUIDE_CONFIG: BroadcastGuideConfig = {
  guideId: BROADCAST_GUIDE_DOC_ID,
  title: 'How to Publish News in Broadcast Studio',
  subtitle:
    'Complete walkthrough from connecting your channel and uploading field clips to studio narration, lower-thirds, and direct YouTube publishing.',
  primaryLanguage: 'te',
  captionLanguage: 'en',
  multiLanguageAudioEnabled: true,
  updatedAt: new Date(0).toISOString(),
  formats: {
    '16:9': {
      format: '16:9',
      labelEn: 'Full Walkthrough (16:9)',
      descriptionEn: 'Step-by-step landscape guide for desktop newsrooms and YouTube.',
      durationSec: 165,
      masterYoutubeId: '',
      languageYoutubeIds: {},
      chapters: [
        {
          id: 'ch-connect',
          index: 1,
          startSec: 0,
          endSec: 25,
          titleEn: 'Open Studio & Connect Channel',
          summaryEn: 'Launch Broadcast Studio from the workspace sidebar and verify your YouTube channel link.',
          captionEn:
            'Step 1: Open Broadcast Studio from the sidebar. Check that your official YouTube channel shows as Connected before publishing.',
          studioStepLabel: 'Setup',
          highlightKey: 'connect',
          narrationScripts: {
            te: 'నమస్కారం! న్యూస్‌ప్రెస్ బ్రాడ్‌కాస్ట్ స్టూడియోలో వార్తలు ఎలా వేయాలో ఇప్పుడు పూర్తిగా చూద్దాం. ముందుగా సైడ్‌బార్ నుండి బ్రాడ్‌కాస్ట్ స్టూడియోను ఓపెన్ చేసి, పై భాగంలో మీ యూట్యూబ్ ఛానెల్ కనెక్ట్ అయిందో లేదో నిర్ధారించుకోండి.',
            en: 'Welcome! Let us walk through publishing news in Broadcast Studio. Open Broadcast Studio from the sidebar and confirm your YouTube channel is connected at the top bar.',
            hi: 'नमस्कार! आइए देखें कि न्यूज़प्रेस ब्रॉडकास्ट स्टूडियो में समाचार कैसे प्रकाशित करें। साइडबार से ब्रॉडकास्ट स्टूडियो खोलें और ऊपर अपना यूट्यूब चैनल कनेक्ट होना सुनिश्चित करें।',
            ta: 'வணக்கம்! நியூஸ்பிரஸ் பிராட்காஸ்ட் ஸ்டுடியோவில் செய்திகளை வெளியிடும் முறையைப் பார்ப்போம். சைட்பாரில் இருந்து ஸ்டுடியோவைத் திறந்து உங்கள் யூடியூப் சேனல் இணைக்கப்பட்டுள்ளதை உறுதி செய்யுங்கள்.',
            kn: 'ನಮಸ್ಕಾರ! ನ್ಯೂಸ್‌ಪ್ರೆಸ್ ಬ್ರಾಡ್‌ಕಾಸ್ಟ್ ಸ್ಟುಡಿಯೋದಲ್ಲಿ ಸುದ್ದಿಗಳನ್ನು ಪ್ರಕಟಿಸುವ ವಿಧಾನವನ್ನು ನೋಡೋಣ. ಸೈಡ್‌ಬಾರ್‌ನಿಂದ ಸ್ಟುಡಿಯೋ ತೆರೆಯಿರಿ ಮತ್ತು ನಿಮ್ಮ ಯೂಟ್ಯೂಬ್ ಚಾನೆಲ್ ಸಂಪರ್ಕಗೊಂಡಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿ.',
            ml: 'നമസ്കാരം! ന്യൂസ്പ്രസ് ബ്രോഡ്കാസ്റ്റ് സ്റ്റുഡിയോയിൽ വാർത്തകൾ എങ്ങനെ പ്രസിദ്ധീകരിക്കാമെന്ന് കാണാം. സൈഡ്ബാറിൽ നിന്ന് സ്റ്റുഡിയോ തുറന്ന് നിങ്ങളുടെ യൂട്യൂബ് ചാനൽ കണക്റ്റ് ചെയ്തിട്ടുണ്ടെന്ന് ഉറപ്പാക്കുക.',
            bn: 'নমস্কার! নিউজপ্রেস ব্রডকাস্ট স্টুডিওতে কীভাবে খবর প্রকাশ করবেন তা দেখে নিন। সাইডবার থেকে স্টুডিও খুলুন এবং আপনার ইউটিউব চ্যানেল সংযুক্ত আছে কিনা নিশ্চিত করুন।',
            mr: 'नमस्कार! न्यूजप्रेस ब्रॉडकास्ट स्टुडिओमध्ये बातम्या कशा प्रकाशित करायच्या ते पाहूया. साइडबारमधून स्टुडिओ उघडा आणि तुमचे यूट्यूब चॅनेल कनेक्ट असल्याची खात्री करा.',
            gu: 'નમસ્તે! ન્યૂઝપ્રેસ બ્રોડકાસ્ટ સ્ટુડિયોમાં સમાચાર કેવી રીતે પ્રકાશિત કરવા તે જોઈએ. સાઇડબારમાંથી સ્ટુડિયો ખોલો અને તમારી યુટ્યુબ ચેનલ કનેક્ટ છે તેની ખાતરી કરો.',
            pa: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਨਿਊਜ਼ਪ੍ਰੈਸ ਬ੍ਰੌਡਕਾਸਟ ਸਟੂਡੀਓ ਵਿੱਚ ਖ਼ਬਰਾਂ ਕਿਵੇਂ ਪ੍ਰਕਾਸ਼ਿਤ ਕਰਨੀਆਂ ਹਨ, ਆਓ ਦੇਖਦੇ ਹਾਂ। ਸਾਈਡਬਾਰ ਤੋਂ ਸਟੂਡੀਓ ਖੋਲ੍ਹੋ ਅਤੇ ਆਪਣਾ ਯੂਟਿਊਬ ਚੈਨਲ ਕਨੈਕਟ ਹੋਣ ਦੀ ਪੁਸ਼ਟੀ ਕਰੋ।',
            or: 'ନମସ୍କାର! ନ୍ୟୁଜପ୍ରେସ୍ ବ୍ରଡକାଷ୍ଟ ଷ୍ଟୁଡିଓରେ କିପରି ଖବର ପ୍ରକାଶ କରିବେ ଆସନ୍ତୁ ଦେଖିବା। ସାଇଡବାରରୁ ଷ୍ଟୁଡିଓ ଖୋଲନ୍ତୁ ଏବଂ ଆପଣଙ୍କ ୟୁଟ୍ୟୁବ ଚ୍ୟାନେଲ ସଂଯୁକ୍ତ ଅଛି କି ନାହିଁ ନିଶ୍ଚିତ କରନ୍ତୁ।',
          },
        },
        {
          id: 'ch-clips',
          index: 2,
          startSec: 25,
          endSec: 55,
          titleEn: 'Upload 1 to 3 Field Clips',
          summaryEn: 'Add ground video footage in order, reorder clips easily, and preview orientation framing.',
          captionEn:
            'Step 2: Upload up to 3 sequential field video clips. Reorder them with the arrows and check your live frame monitor.',
          studioStepLabel: 'Step 1 · Footage',
          highlightKey: 'clips',
          narrationScripts: {
            te: 'ఇప్పుడు ఒకటి నుండి మూడు ఫీల్డ్ వీడియో క్లిప్పులను వరుసగా అప్‌లోడ్ చేయండి. ఆరో బటన్లతో క్లిప్పుల క్రమాన్ని సులభంగా మార్చుకోవచ్చు. పక్కనే ఉన్న ప్రివ్యూ మానిటర్‌లో ఫుటేజ్ ఫ్రేమింగ్ తక్షణమే కనిపిస్తుంది.',
            en: 'Next, upload one to three sequential field video clips. Reorder clips anytime with the arrow controls and preview your framing live on the monitor.',
            hi: 'अब क्रम से एक से तीन फील्ड वीडियो क्लिप अपलोड करें। तीर बटन से क्लिप का क्रम बदलें और मॉनिटर पर लाइव फ्रेमिंग देखें।',
            ta: 'அடுத்து, ஒன்று முதல் மூன்று கள வீடியோ கிளிப்களை வரிசையாகப் பதிவேற்றுங்கள். அம்பு பொத்தான்கள் மூலம் வரிசையை மாற்றி நேரடி முன்னோட்டத்தைப் பாருங்கள்.',
            kn: 'ಮುಂದೆ, ಒಂದರಿಂದ ಮೂರು ಫೀಲ್ಡ್ ವೀಡಿಯೊ ಕ್ಲಿಪ್‌ಗಳನ್ನು ಕ್ರಮವಾಗಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಬಾಣದ ಗುರುತುಗಳಿಂದ ಕ್ರಮವನ್ನು ಬದಲಿಸಿ ಮಾನಿಟರ್‌ನಲ್ಲಿ ಫ್ರೇಮಿಂಗ್ ಪರಿಶೀಲಿಸಿ.',
            ml: 'അടുത്തതായി, ഒന്നുമുതൽ മൂന്നുവരെ ഫീൽഡ് വീഡിയോ ക്ലിപ്പുകൾ ക്രമമായി അപ്‌ലോഡ് ചെയ്യുക. ആരോ ബട്ടണുകൾ ഉപയോഗിച്ച് ക്രമം മാറ്റി പ്രിവ്യൂ മോണിറ്ററിൽ കാണാം.',
            bn: 'এবার পরপর এক থেকে তিনটি ফিল্ড ভিডিও ক্লিপ আপলোড করুন। অ্যারো বোতাম দিয়ে ক্রম সাজিয়ে প্রিভিউ মনিটরে ফ্রেমিং দেখে নিন।',
            mr: 'पुढे, एकापासून तीनपर्यंत फील्ड व्हिडिओ क्लिप्स क्रमाने अपलोड करा. बाणाच्या बटणांनी त्यांचा क्रम बदला आणि मॉनिटरवर थेट फ्रेमिंग पहा.',
            gu: 'હવે ક્રમમાં એકથી ત્રણ ફિલ્ડ વિડિઓ ક્લિપ્સ અપલોડ કરો. તીર બટનથી ક્રમ બદલો અને મોનિટર પર લાઇવ ફ્રેમિંગ જુઓ.',
            pa: 'ਹੁਣ ਕ੍ਰਮ ਅਨੁਸਾਰ ਇੱਕ ਤੋਂ ਤਿੰਨ ਫੀਲਡ ਵੀਡੀਓ ਕਲਿੱਪ ਅਪਲੋਡ ਕਰੋ। ਤੀਰ ਬਟਨਾਂ ਨਾਲ ਕ੍ਰਮ ਬਦਲੋ ਅਤੇ ਮਾਨੀਟਰ ਤੇ ਲਾਈਵ ਫਰੇਮਿੰਗ ਵੇਖੋ।',
            or: 'ବର୍ତ୍ତମାନ କ୍ରମାନ୍ୱୟରେ ଏକରୁ ତିନୋଟି ଫିଲ୍ଡ ଭିଡିଓ କ୍ଲିପ୍ ଅପଲୋଡ୍ କରନ୍ତୁ। ଆରୋ ବଟନରେ କ୍ରମ ବଦଳାଇ ମନିଟରରେ ଲାଇଭ୍ ଫ୍ରେମିଂ ଦେଖନ୍ତୁ।',
          },
        },
        {
          id: 'ch-story',
          index: 3,
          startSec: 55,
          endSec: 90,
          titleEn: 'Add Story, Location & Ticker',
          summaryEn: 'Paste your reporter dispatch in English or any Indian language, set location pin and breaking ticker.',
          captionEn:
            'Step 3: Paste the news story manuscript in your publishing language. Enter the location badge and scrolling ticker headline.',
          studioStepLabel: 'Step 1 · Copy',
          highlightKey: 'story',
          narrationScripts: {
            te: 'కుడి వైపు ఉన్న స్టోరీ బాక్స్‌లో మీ వార్తా సమాచారాన్ని తెలుగు లేదా ఏదైనా భారతీయ భాషలో టైప్ చేయండి లేదా పేస్ట్ చేయండి. ప్రాంతం పేరు మరియు స్క్రోలింగ్ టిక్కర్ హెడ్‌లైన్ ఇవ్వగానే ప్రివ్యూపై అవి బ్రాడ్‌కాస్ట్ స్టైల్‌లో కనిపిస్తాయి.',
            en: 'Paste or write your reporter dispatch in English or any Indian regional language. Add the location badge and ticker headline to see authentic broadcast graphics instantly.',
            hi: 'दाईं ओर के बॉक्स में अपनी रिपोर्ट हिंदी या किसी भी भारतीय भाषा में लिखें या पेस्ट करें। स्थान का नाम और टिकर हेडलाइन जोड़ते ही स्क्रीन पर ब्रॉडकास्ट ग्राफिक्स दिखेंगे।',
            ta: 'வலதுபுறப் பெட்டியில் உங்கள் செய்தியைத் தமிழ் அல்லது எந்த இந்திய மொழியிலும் தட்டச்சு செய்யுங்கள். இடம் மற்றும் டிக்கர் தலைப்பைச் சேர்த்தவுடன் ஒளிபரப்பு கிராபிக்ஸ் உடனே தோன்றும்.',
            kn: 'ಬಲಭಾಗದ ಬಾಕ್ಸ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಸುದ್ದಿಯನ್ನು ಕನ್ನಡ ಅಥವಾ ಯಾವುದೇ ಭಾರತೀಯ ಭಾಷೆಯಲ್ಲಿ ಬರೆಯಿರಿ. ಸ್ಥಳ ಮತ್ತು ಟಿಕ್ಕರ್ ಹೆಡ್‌ಲೈನ್ ಸೇರಿಸಿದ ತಕ್ಷಣ ಬ್ರಾಡ್‌ಕಾಸ್ಟ್ ಗ್ರಾಫಿಕ್ಸ್ ಕಾಣಿಸುತ್ತವೆ.',
            ml: 'വലതുവശത്തുള്ള ബോക്സിൽ നിങ്ങളുടെ വാർത്ത മലയാളത്തിലോ മറ്റ് ഇന്ത്യൻ ഭാഷകളിലോ ചേർക്കുക. ലൊക്കേഷനും ടിക്കർ ഹെഡ്‌ലൈനും നൽകിയാൽ ഉടൻ ഗ്രാഫിക്സ് കാണാം.',
            bn: 'ডানদিকের বক্সে আপনার সংবাদ বাংলা বা যেকোনো ভারতীয় ভাষায় লিখুন বা পেস্ট করুন। লোকেশন ও টিকার হেডলাইন যোগ করলেই ব্রডকাস্ট গ্রাফিক্স দেখা যাবে।',
            mr: 'उजव्या बाजूच्या बॉक्समध्ये तुमची बातमी मराठी किंवा कोणत्याही भारतीय भाषेत लिहा. ठिकाण आणि टिकर हेडलाइन जोडताच ब्रॉडकास्ट ग्राफिक्स दिसतील.',
            gu: 'જમણી બાજુના બોક્સમાં તમારા સમાચાર ગુજરાતી અથવા કોઈપણ ભારતીય ભાષામાં લખો. સ્થળ અને ટિકર હેડલાઇન ઉમેરતાં જ બ્રોડકાસ્ટ ગ્રાફિક્સ દેખાશે.',
            pa: 'ਸੱਜੇ ਪਾਸੇ ਦੇ ਬਕਸੇ ਵਿੱਚ ਆਪਣੀ ਖ਼ਬਰ ਪੰਜਾਬੀ ਜਾਂ ਕਿਸੇ ਵੀ ਭਾਰਤੀ ਭਾਸ਼ਾ ਵਿੱਚ ਲਿਖੋ। ਸਥਾਨ ਅਤੇ ਟਿੱਕਰ ਹੈੱਡਲਾਈਨ ਜੋੜਦੇ ਹੀ ਬ੍ਰੌਡਕਾਸਟ ਗ੍ਰਾਫਿਕਸ ਦਿਖਾਈ ਦੇਣਗੇ।',
            or: 'ଡାହାଣ ପାର୍ଶ୍ୱ ବକ୍ସରେ ଆପଣଙ୍କ ଖବର ଓଡ଼ିଆ କିମ୍ବା ଯେକୌଣସି ଭାରତୀୟ ଭାଷାରେ ଲେଖନ୍ତୁ। ସ୍ଥାନ ଓ ଟିକର ହେଡଲାଇନ ଦେବା ମାତ୍ରେ ବ୍ରଡକାଷ୍ଟ ଗ୍ରାଫିକ୍ସ ଦେଖାଯିବ।',
          },
        },
        {
          id: 'ch-voice',
          index: 4,
          startSec: 90,
          endSec: 120,
          titleEn: 'Select Anchor Voice & Branding',
          summaryEn: 'Choose language, anchor presenter voice, reading pace, channel logo watermark, and lower-thirds.',
          captionEn:
            'Step 4: Choose your broadcast language, newsroom anchor voice, speaking pace, logo bug, and lower-third banner style.',
          studioStepLabel: 'Step 1 · Studio Look',
          highlightKey: 'voice',
          narrationScripts: {
            te: 'వార్తను చదవడానికి మీకు నచ్చిన భాష, న్యూస్ యాంకర్ గొంతు మరియు స్పీడ్ ఎంచుకోండి. ఛానెల్ సెట్టింగ్స్ నుండి సేవ్ చేసిన లోగో, వాటర్‌మార్క్, ఇంట్రో మరియు లోయర్-థర్డ్ బ్యానర్లు ప్రతి వీడియోకు సహజంగా జతచేయబడతాయి.',
            en: 'Pick your broadcast language, newsroom anchor voice, and delivery pace. Your saved channel logo, watermark, intro clip, and lower-third banner apply cleanly to every bulletin.',
            hi: 'अपनी प्रसारण भाषा, न्यूज़ एंकर की आवाज़ और गति चुनें। चैनल सेटिंग्स से सहेजा गया लोगो, वॉटरमार्क, इंट्रो और लोअर-थर्ड बैनर हर वीडियो में जुड़ जाएगा।',
            ta: 'உங்கள் ஒளிபரப்பு மொழி, செய்தி வாசிப்பாளர் குரல் மற்றும் வேகத்தைத் தேர்ந்தெடுங்கள். உங்கள் சேனல் லோகோ, வாட்டர்மார்க் மற்றும் லோவர்-தேர்ட் பேனர் தானாகவே இணையும்.',
            kn: 'ನಿಮ್ಮ ಪ್ರಸಾರ ಭಾಷೆ, ಆಂಕರ್ ಧ್ವನಿ ಮತ್ತು ವೇಗವನ್ನು ಆಯ್ಕೆಮಾಡಿ. ನಿಮ್ಮ ಚಾನೆಲ್ ಲೋಗೋ, ವಾಟರ್‌ಮಾರ್ಕ್ ಮತ್ತು ಲೋವರ್-ಥರ್ಡ್ ಬ್ಯಾನರ್ ಪ್ರತಿ ವೀಡಿಯೊಗೆ ಅನ್ವಯವಾಗುತ್ತವೆ.',
            ml: 'നിങ്ങളുടെ പ്രക്ഷേപണ ഭാഷ, വാർത്താ അവതാരകന്റെ ശബ്ദം, വേഗത എന്നിവ തിരഞ്ഞെടുക്കുക. ചാനൽ ലോഗോ, വാട്ടർമാർക്ക്, ലോവർ-തേർഡ് ബാനർ എന്നിവ ഓരോ വീഡിയോയിലും ചേരും.',
            bn: 'আপনার সম্প্রচার ভাষা, অ্যাঙ্কর কণ্ঠ এবং গতি নির্বাচন করুন। সংরক্ষিত চ্যানেল লোগো, ওয়াটারমার্ক এবং লোয়ার-থার্ড ব্যানার প্রতিটি ভিডিওতে যুক্ত হবে।',
            mr: 'तुमची प्रसारण भाषा, अँकरचा आवाज आणि वेग निवडा. तुमचा चॅनेल लोगो, वॉटरमार्क आणि लोअर-थर्ड बॅनर प्रत्येक व्हिडिओला जोडला जाईल.',
            gu: 'તમારી પ્રસારણ ભાષા, એન્કરનો અવાજ અને ઝડપ પસંદ કરો. તમારો ચેનલ લોગો, વોટરમાર્ક અને લોઅર-થર્ડ બેનર દરેક વિડિઓમાં જોડાશે.',
            pa: 'ਆਪਣੀ ਪ੍ਰਸਾਰਣ ਭਾਸ਼ਾ, ਐਂਕਰ ਦੀ ਆਵਾਜ਼ ਅਤੇ ਰਫ਼ਤਾਰ ਚੁਣੋ। ਤੁਹਾਡਾ ਚੈਨਲ ਲੋਗੋ, ਵਾਟਰਮਾਰਕ ਅਤੇ ਲੋਅਰ-ਥਰਡ ਬੈਨਰ ਹਰ ਵੀਡੀਓ ਵਿੱਚ ਲੱਗੇਗਾ।',
            or: 'ଆପଣଙ୍କ ପ୍ରସାରଣ ଭାଷା, ଆଙ୍କର କଣ୍ଠସ୍ୱର ଏବଂ ଗତି ବାଛନ୍ତୁ। ଆପଣଙ୍କ ଚ୍ୟାନେଲ ଲୋଗୋ, ୱାଟରମାର୍କ ଓ ଲୋୟର-ଥର୍ଡ ବ୍ୟାନର ପ୍ରତ୍ୟେକ ଭିଡିଓରେ ଯୋଡ଼ି ହେବ।',
          },
        },
        {
          id: 'ch-review',
          index: 5,
          startSec: 120,
          endSec: 145,
          titleEn: 'Review Script & Mastered Audio',
          summaryEn: 'Inspect the crisp 60–70 word bulletin script, audition the audio, and edit title, tags, and cover.',
          captionEn:
            'Step 5: Review the formatted 60–70 word broadcast script, audition the studio narration, and refine your YouTube title, tags, and cover.',
          studioStepLabel: 'Step 2 · Review',
          highlightKey: 'review',
          narrationScripts: {
            te: 'రెండవ దశలో సిద్ధమైన 60 నుండి 70 పదాల బ్రాడ్‌కాస్ట్ స్క్రిప్ట్‌ను సరిచూసుకోండి. స్టూడియో ఆడియోను ప్లే చేసి వినండి, అవసరమైతే స్క్రిప్ట్ మార్చి మళ్ళీ రికార్డ్ చేయండి. అలాగే యూట్యూబ్ టైటిల్, డిస్క్రిప్షన్, ట్యాగ్స్ మరియు థంబ్‌నెయిల్ ప్రివ్యూను తనిఖీ చేయండి.',
            en: 'In Step 2, review the crisp sixty to seventy word anchor script, audition the mastered audio, re-record if edited, and check your YouTube title, tags, and cover thumbnail.',
            hi: 'चरण 2 में तैयार 60 से 70 शब्दों की स्क्रिप्ट की समीक्षा करें। ऑडियो सुनें, ज़रूरत हो तो बदलाव कर दोबारा रिकॉर्ड करें और यूट्यूब टाइटल, टैग व थंबनेल जांचें।',
            ta: 'படி 2-ல் தயாரான 60–70 வார்த்தை செய்தி உரையைச் சரிபார்க்கவும். ஆடியோவைக் கேட்டு, தேவைப்பட்டால் திருத்தி, யூடியூப் தலைப்பு, டேக்ஸ் மற்றும் தம்ப்நெயிலைச் சரிபாருங்கள்.',
            kn: 'ಹಂತ 2 ರಲ್ಲಿ ಸಿದ್ಧವಾದ 60–70 ಪದಗಳ ಸ್ಕ್ರಿಪ್ಟ್ ಪರಿಶೀಲಿಸಿ. ಆಡಿಯೋ ಕೇಳಿ, ಅಗತ್ಯವಿದ್ದರೆ ತಿದ್ದುಪಡಿ ಮಾಡಿ ಮತ್ತು ಯೂಟ್ಯೂಬ್ ಶೀರ್ಷಿಕೆ, ಟ್ಯಾಗ್ಸ್ ಹಾಗೂ ಥಂಬ್‌ನೇಲ್ ದೃಢಪಡಿಸಿ.',
            ml: 'ഘട്ടം 2-ൽ തയ്യാറായ 60–70 വാക്കുകളുള്ള സ്ക്രിപ്റ്റ് പരിശോധിക്കുക. ഓഡിയോ കേട്ട് ആവശ്യമെങ്കിൽ മാറ്റം വരുത്തി യൂട്യൂബ് ടൈറ്റിലും തംബ്നെയ്‌ലും ഉറപ്പാക്കുക.',
            bn: 'ধাপ ২-এ প্রস্তুত ৬০–৭০ শব্দের স্ক্রিপ্ট যাচাই করুন। অডিও শুনে প্রয়োজনে সম্পাদনা করুন এবং ইউটিউব শিরোনাম, ট্যাগ ও থাম্বনেইল দেখে নিন।',
            mr: 'टप्पा २ मध्ये तयार झालेली ६०–७० शब्दांची स्क्रिप्ट तपासा. ऑडिओ ऐका, गरज असल्यास पुन्हा रेकॉर्ड करा आणि यूट्यूब शीर्षक, टॅग्स व थंबनेल पहा.',
            gu: 'પગલાં 2 માં તૈયાર 60–70 શબ્દોની સ્ક્રિપ્ટ ચકાસો. ઓડિયો સાંભળો, જરૂર હોય તો ફેરફાર કરો અને યુટ્યુબ ટાઇટલ, ટેગ્સ અને થંબનેઇલ જુઓ.',
            pa: 'ਪੜਾਅ 2 ਵਿੱਚ ਤਿਆਰ 60–70 ਸ਼ਬਦਾਂ ਦੀ ਸਕ੍ਰਿਪਟ ਦੀ ਜਾਂਚ ਕਰੋ। ਆਡੀਓ ਸੁਣੋ, ਲੋੜ ਹੋਵੇ ਤਾਂ ਬਦਲੋ ਅਤੇ ਯੂਟਿਊਬ ਟਾਈਟਲ, ਟੈਗਸ ਤੇ ਥੰਬਨੇਲ ਦੇਖੋ।',
            or: 'ସୋପାନ ୨ ରେ ପ୍ରସ୍ତୁତ ୬୦–୭୦ ଶବ୍ଦର ସ୍କ୍ରିପ୍ଟ ଯାଞ୍ଚ କରନ୍ତୁ। ଅଡିଓ ଶୁଣି ଆବଶ୍ୟକ ହେଲେ ବଦଳାନ୍ତୁ ଏବଂ ୟୁଟ୍ୟୁବ ଶୀର୍ଷକ, ଟ୍ୟାଗ୍ ଓ ଥମ୍ବନେଲ ଦେଖନ୍ତୁ।',
          },
        },
        {
          id: 'ch-publish',
          index: 6,
          startSec: 145,
          endSec: 165,
          titleEn: 'Publish to YouTube or Queue',
          summaryEn: 'Go live directly on YouTube or send to the Broadcast Queue with P1/P2/P3 priority tracking.',
          captionEn:
            'Step 6: Click Publish to YouTube for direct public release, or send to the Broadcast Queue (P1/P2/P3). Track progress in Broadcast History.',
          studioStepLabel: 'Step 2 · Publish',
          highlightKey: 'publish',
          narrationScripts: {
            te: 'అన్నీ సరిగ్గా ఉన్నాయని నిర్ధారించుకున్నాక "Publish to YouTube" బటన్ నొక్కండి లేదా బ్రేకింగ్ ప్రయారిటీతో బ్రాడ్‌కాస్ట్ క్యూలో చేర్చండి. కొన్ని నిమిషాల్లో మీ వార్త యూట్యూబ్‌లో లైవ్ అవుతుంది; లైవ్ స్టేటస్ మరియు లింక్‌లను బ్రాడ్‌కాస్ట్ హిస్టరీలో ఎప్పుడైనా చూడవచ్చు.',
            en: 'When everything looks ready, click Publish to YouTube for immediate release or add the story to the Broadcast Queue with P1, P2, or P3 priority. Track every finished link in Broadcast History.',
            hi: 'सब कुछ तैयार होने पर सीधे Publish to YouTube पर क्लिक करें या P1/P2/P3 प्राथमिकता के साथ ब्रॉडकास्ट क्यू में जोड़ें। सभी प्रकाशित लिंक ब्रॉडकास्ट हिस्ट्री में देखें।',
            ta: 'அனைத்தும் தயாரானதும் Publish to YouTube அழுத்துங்கள் அல்லது P1/P2/P3 முன்னுரிமையுடன் வரிசையில் சேருங்கள். முடிந்த இணைப்புகளை பிராட்காஸ்ட் ஹிஸ்டரியில் பாருங்கள்.',
            kn: 'ಎಲ್ಲವೂ ಸಿದ್ಧವಾದಾಗ Publish to YouTube ಒತ್ತಿ ಅಥವಾ P1/P2/P3 ಆದ್ಯತೆಯೊಂದಿಗೆ ಕ್ಯೂಗೆ ಸೇರಿಸಿ. ಪ್ರಕಟವಾದ ಲಿಂಕ್‌ಗಳನ್ನು ಬ್ರಾಡ್‌ಕಾಸ್ಟ್ ಹಿಸ್ಟರಿಯಲ್ಲಿ ನೋಡಿ.',
            ml: 'എല്ലാം ശരിയായാൽ Publish to YouTube ക്ലിക്ക് ചെയ്യുകയോ P1/P2/P3 മുൻഗണനയോടെ ക്യൂവിലേക്ക് ചേർക്കുകയോ ചെയ്യുക. ലിങ്കുകൾ ഹിസ്റ്ററിയിൽ ലഭ്യമാണ്.',
            bn: 'সব ঠিক থাকলে Publish to YouTube-এ ক্লিক করুন অথবা P1/P2/P3 অগ্রাধিকার সহ কিউতে পাঠান। প্রকাশিত লিঙ্কগুলি ব্রডকাস্ট হিস্ট্রিতে দেখুন।',
            mr: 'सर्व तयार झाल्यावर Publish to YouTube दाबा किंवा P1/P2/P3 प्राधान्याने रांगेत जोडा. प्रकाशित लिंक्स ब्रॉडकास्ट हिस्ट्रीमध्ये पहा.',
            gu: 'બધું તૈયાર થાય ત્યારે Publish to YouTube દબાવો અથવા P1/P2/P3 પ્રાથમિકતા સાથે ક્યૂમાં ઉમેરો. બધી લિંક્સ બ્રોડકાસ્ટ હિસ્ટરીમાં જુઓ.',
            pa: 'ਸਭ ਤਿਆਰ ਹੋਣ ਤੇ Publish to YouTube ਦਬਾਓ ਜਾਂ P1/P2/P3 ਤਰਜੀਹ ਨਾਲ ਕਿਊ ਵਿੱਚ ਜੋੜੋ। ਸਾਰੇ ਲਿੰਕ ਬ੍ਰੌਡਕਾਸਟ ਹਿਸਟਰੀ ਵਿੱਚ ਵੇਖੋ।',
            or: 'ସବୁ ପ୍ରସ୍ତୁତ ହେଲେ Publish to YouTube ଦବାନ୍ତୁ କିମ୍ବା P1/P2/P3 ପ୍ରାଥମିକତା ସହ କ୍ୟୁରେ ଯୋଡ଼ନ୍ତୁ। ପ୍ରକାଶିତ ଲିଙ୍କଗୁଡ଼ିକୁ ବ୍ରଡକାଷ୍ଟ ହିଷ୍ଟ୍ରୀରେ ଦେଖନ୍ତୁ।',
          },
        },
      ],
    },
    '9:16': {
      format: '9:16',
      labelEn: 'Quick Short (9:16)',
      descriptionEn: 'Vertical 60-second summary formatted for Shorts, Reels, and mobile newsrooms.',
      durationSec: 60,
      masterYoutubeId: '',
      languageYoutubeIds: {},
      chapters: [
        {
          id: 'sh-open',
          index: 1,
          startSec: 0,
          endSec: 12,
          titleEn: 'Open Studio & Upload Clips',
          summaryEn: 'Launch Broadcast Studio and attach up to 3 field footage clips.',
          captionEn: '1. Open Broadcast Studio, verify your connected YouTube channel, and upload 1–3 field clips.',
          studioStepLabel: '01 · Upload',
          highlightKey: 'clips',
          narrationScripts: {
            te: 'న్యూస్‌ప్రెస్ బ్రాడ్‌కాస్ట్ స్టూడియోలో ఒక్క నిమిషంలో వార్తను యూట్యూబ్‌లో వేయండి! ముందుగా ఒకటి నుండి మూడు ఫీల్డ్ వీడియో క్లిప్పులను అప్‌లోడ్ చేయండి.',
            en: 'Publish news to YouTube in under a minute! Open Broadcast Studio and upload one to three field footage clips.',
            hi: 'एक मिनट में न्यूज़प्रेस ब्रॉडकास्ट स्टूडियो से खबर यूट्यूब पर डालें! पहले 1 से 3 फील्ड वीडियो क्लिप अपलोड करें।',
            ta: 'ஒரு நிமிடத்தில் செய்தியை யூடியூபில் வெளியிடுங்கள்! ஸ்டுடியோவைத் திறந்து 1 முதல் 3 வீடியோ கிளிப்களைப் பதிவேற்றுங்கள்.',
            kn: 'ಒಂದು ನಿಮಿಷದಲ್ಲಿ ಸುದ್ದಿಯನ್ನು ಯೂಟ್ಯೂಬ್‌ಗೆ ಪ್ರಕಟಿಸಿ! ಸ್ಟುಡಿಯೋ ತೆರೆದು 1 ರಿಂದ 3 ವೀಡಿಯೊ ಕ್ಲಿಪ್‌ಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
            ml: 'ഒരു മിനിറ്റിനുള്ളിൽ വാർത്ത യൂട്യൂബിൽ പ്രസിദ്ധീകരിക്കൂ! സ്റ്റുഡിയോ തുറന്ന് 1 മുതൽ 3 ക്ലിപ്പുകൾ അപ്‌ലോഡ് ചെയ്യുക.',
            bn: 'এক মিনিটেই ইউটিউবে খবর প্রকাশ করুন! স্টুডিও খুলে ১ থেকে ৩টি ফিল্ড ক্লিপ আপলোড করুন।',
            mr: 'एका मिनिटात बातमी यूट्यूबवर प्रकाशित करा! स्टुडिओ उघडून १ ते ३ व्हिडिओ क्लिप्स अपलोड करा.',
            gu: 'એક મિનિટમાં સમાચાર યુટ્યુબ પર મૂકો! સ્ટુડિયો ખોલીને 1 થી 3 ક્લિપ્સ અપલોડ કરો.',
            pa: 'ਇੱਕ ਮਿੰਟ ਵਿੱਚ ਖ਼ਬਰ ਯੂਟਿਊਬ ਤੇ ਪਾਓ! ਸਟੂਡੀਓ ਖੋਲ੍ਹ ਕੇ 1 ਤੋਂ 3 ਕਲਿੱਪ ਅਪਲੋਡ ਕਰੋ।',
            or: 'ଗୋଟିଏ ମିନିଟରେ ୟୁଟ୍ୟୁବରେ ଖବର ପ୍ରକାଶ କରନ୍ତୁ! ଷ୍ଟୁଡିଓ ଖୋଲି ୧ ରୁ ୩ଟି କ୍ଲିପ୍ ଅପଲୋଡ୍ କରନ୍ତୁ।',
          },
        },
        {
          id: 'sh-story',
          index: 2,
          startSec: 12,
          endSec: 26,
          titleEn: 'Paste Copy & Add Ticker',
          summaryEn: 'Enter story text, location badge, and breaking news ticker.',
          captionEn: '2. Paste your dispatch in any Indian language, set the location pin, and add the ticker headline.',
          studioStepLabel: '02 · Copy',
          highlightKey: 'story',
          narrationScripts: {
            te: 'వార్తను తెలుగు లేదా మీ భాషలో పేస్ట్ చేసి, ప్రాంతం పేరు మరియు స్క్రోలింగ్ టిక్కర్ హెడ్‌లైన్ ఇవ్వండి.',
            en: 'Paste your dispatch in Telugu or any Indian language, then add the location badge and scrolling ticker headline.',
            hi: 'अपनी खबर पेस्ट करें, स्थान का नाम चुनें और ब्रेकिंग टिकर हेडलाइन जोड़ें।',
            ta: 'செய்தியை ஒட்டி, இடம் மற்றும் பிரேக்கிங் டிக்கர் தலைப்பைச் சேருங்கள்.',
            kn: 'ಸುದ್ದಿಯನ್ನು ಪೇಸ್ಟ್ ಮಾಡಿ, ಸ್ಥಳ ಮತ್ತು ಬ್ರೇಕಿಂಗ್ ಟಿಕ್ಕರ್ ಹೆಡ್‌ಲೈನ್ ಸೇರಿಸಿ.',
            ml: 'വാർത്ത പേസ്റ്റ് ചെയ്ത് സ്ഥലവും ടിക്കർ ഹെഡ്‌ലൈനും ചേർക്കുക.',
            bn: 'সংবাদ পেস্ট করে লোকেশন এবং ব্রেকিং টিকার হেডলাইন যোগ করুন।',
            mr: 'बातमी पेस्ट करून ठिकाण आणि ब्रेकिंग टिकर हेडलाइन जोडा.',
            gu: 'સમાચાર પેસ્ટ કરીને સ્થળ અને બ્રેકિંગ ટિકર હેડલાઇન ઉમેરો.',
            pa: 'ਖ਼ਬਰ ਪੇਸਟ ਕਰਕੇ ਸਥਾਨ ਅਤੇ ਬ੍ਰੇਕਿੰਗ ਟਿੱਕਰ ਹੈੱਡਲਾਈਨ ਜੋੜੋ।',
            or: 'ଖବର ପେଷ୍ଟ କରି ସ୍ଥାନ ଓ ବ୍ରେକିଂ ଟିକର ହେଡଲାଇନ ଦିଅନ୍ତୁ।',
          },
        },
        {
          id: 'sh-voice',
          index: 3,
          startSec: 26,
          endSec: 42,
          titleEn: 'Choose Anchor & Review Audio',
          summaryEn: 'Select presenter voice, brand logo bug, and preview mastered audio.',
          captionEn: '3. Select your anchor voice & channel branding. Review the 60–70w script and audition audio in Step 2.',
          studioStepLabel: '03 · Audio',
          highlightKey: 'review',
          narrationScripts: {
            te: 'యాంకర్ గొంతు, ఛానెల్ లోగో ఎంచుకోండి. రెండవ దశలో 60 పదాల స్క్రిప్ట్ మరియు స్టూడియో ఆడియోను ఒకసారి ప్రివ్యూ చేయండి.',
            en: 'Select your anchor voice and channel branding. In Step 2, review the crisp script and audition the mastered audio.',
            hi: 'एंकर की आवाज़ और चैनल लोगो चुनें। चरण 2 में स्क्रिप्ट और ऑडियो सुनकर पुष्टि करें।',
            ta: 'குரல் மற்றும் சேனல் லோகோவைத் தேர்ந்தெடுத்து, படி 2-ல் ஸ்கிரிப்ட் மற்றும் ஆடியோவைக் கேளுங்கள்.',
            kn: 'ಆಂಕರ್ ಧ್ವನಿ ಮತ್ತು ಚಾನೆಲ್ ಲೋಗೋ ಆಯ್ಕೆಮಾಡಿ, ಹಂತ 2 ರಲ್ಲಿ ಸ್ಕ್ರಿಪ್ಟ್ ಮತ್ತು ಆಡಿಯೋ ಪರಿಶೀಲಿಸಿ.',
            ml: 'ശബ്ദവും ലോഗോയും തിരഞ്ഞെടുത്ത് ഘട്ടം 2-ൽ സ്ക്രിപ്റ്റും ഓഡിയോയും പരിശോധിക്കുക.',
            bn: 'অ্যাঙ্কর কণ্ঠ ও লোগো বেছে নিয়ে ধাপ ২-এ স্ক্রিপ্ট ও অডিও শুনে নিন।',
            mr: 'अँकरचा आवाज व लोगो निवडून टप्पा २ मध्ये स्क्रिप्ट आणि ऑडिओ तपासा.',
            gu: 'એન્કર અવાજ અને લોગો પસંદ કરી પગલાં 2 માં સ્ક્રિપ્ટ અને ઓડિયો સાંભળો.',
            pa: 'ਐਂਕਰ ਦੀ ਆਵਾਜ਼ ਤੇ ਲੋਗੋ ਚੁਣੋ, ਪੜਾਅ 2 ਵਿੱਚ ਸਕ੍ਰਿਪਟ ਤੇ ਆਡੀਓ ਸੁਣੋ।',
            or: 'ଆଙ୍କର କଣ୍ଠ ଓ ଲୋଗୋ ବାଛି ସୋପାନ ୨ ରେ ସ୍କ୍ରିପ୍ଟ ଓ ଅଡିଓ ଯାଞ୍ଚ କରନ୍ତୁ।',
          },
        },
        {
          id: 'sh-publish',
          index: 4,
          startSec: 42,
          endSec: 60,
          titleEn: 'Go Live on YouTube',
          summaryEn: 'Direct public publish or priority queue with live Broadcast History tracking.',
          captionEn: '4. Click Publish to YouTube or queue with P1/P2/P3 priority. Track every live link in Broadcast History.',
          studioStepLabel: '04 · Publish',
          highlightKey: 'publish',
          narrationScripts: {
            te: 'చివరగా "Publish to YouTube" నొక్కండి లేదా క్యూలో చేర్చండి. మీ వార్త నేరుగా యూట్యూబ్‌లో లైవ్ అవుతుంది!',
            en: 'Click Publish to YouTube or add to your Broadcast Queue. Your news bulletin goes live directly on YouTube!',
            hi: 'आखिर में Publish to YouTube पर क्लिक करें या क्यू में डालें। आपकी खबर सीधे यूट्यूब पर लाइव होगी!',
            ta: 'இறுதியில் Publish to YouTube அழுத்துங்கள். உங்கள் செய்தி நேரடியாக யூடியூபில் வெளியாகும்!',
            kn: 'ಕೊನೆಯಲ್ಲಿ Publish to YouTube ಒತ್ತಿ. ನಿಮ್ಮ ಸುದ್ದಿ ನೇರವಾಗಿ ಯೂಟ್ಯೂಬ್‌ನಲ್ಲಿ ಲೈವ್ ಆಗುತ್ತದೆ!',
            ml: 'അവസാനം Publish to YouTube ക്ലിക്ക് ചെയ്യുക. നിങ്ങളുടെ വാർത്ത നേരിട്ട് യൂട്യൂബിൽ ലൈവാകും!',
            bn: 'শেষে Publish to YouTube-এ ক্লিক করুন। আপনার খবর সরাসরি ইউটিউবে লাইভ হবে!',
            mr: 'शेवटी Publish to YouTube वर क्लिक करा. तुमची बातमी थेट यूट्यूबवर लाइव्ह होईल!',
            gu: 'છેલ્લે Publish to YouTube પર ક્લિક કરો. તમારા સમાચાર સીધા યુટ્યુબ પર લાઇવ થશે!',
            pa: 'ਅੰਤ ਵਿੱਚ Publish to YouTube ਦਬਾਓ। ਤੁਹਾਡੀ ਖ਼ਬਰ ਸਿੱਧੀ ਯੂਟਿਊਬ ਤੇ ਲਾਈਵ ਹੋਵੇਗੀ!',
            or: 'ଶେଷରେ Publish to YouTube କ୍ଲିକ୍ କରନ୍ତୁ। ଆପଣଙ୍କ ଖବର ସିଧା ୟୁଟ୍ୟୁବରେ ଲାଇଭ୍ ହେବ!',
          },
        },
      ],
    },
  },
};

export function extractYouTubeVideoId(input?: string | null): string {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return YOUTUBE_ID_REGEX.test(seg) ? seg : '';
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = parsed.searchParams.get('v') || '';
      if (YOUTUBE_ID_REGEX.test(vParam)) return vParam;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1] && YOUTUBE_ID_REGEX.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    const match = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/);
    if (match && match[1]) return match[1];
  }
  return '';
}

export function resolveYouTubeIdForLanguage(
  formatConfig: BroadcastGuideFormatConfig,
  language: SupportedIndianLanguage
): { videoId: string; isDedicatedLanguageTrack: boolean } {
  const overrideId = extractYouTubeVideoId(formatConfig.languageYoutubeIds?.[language]);
  if (overrideId) {
    return { videoId: overrideId, isDedicatedLanguageTrack: true };
  }
  const masterId = extractYouTubeVideoId(formatConfig.masterYoutubeId);
  return { videoId: masterId, isDedicatedLanguageTrack: false };
}

export function buildYouTubeEmbedUrl(params: {
  videoId: string;
  startSec?: number;
  language?: SupportedIndianLanguage;
  autoplay?: boolean;
}): string {
  const cleanId = extractYouTubeVideoId(params.videoId);
  if (!cleanId) return '';
  const query = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    cc_load_policy: '1',
    cc_lang_pref: 'en',
  });
  if (params.language) {
    query.set('hl', params.language);
  }
  if (params.startSec && params.startSec > 0) {
    query.set('start', String(Math.floor(params.startSec)));
  }
  if (params.autoplay) {
    query.set('autoplay', '1');
  }
  return `https://www.youtube-nocookie.com/embed/${cleanId}?${query.toString()}`;
}

export function formatGuideTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSrtTime(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(msTotal / 3_600_000);
  const mins = Math.floor((msTotal % 3_600_000) / 60_000);
  const secs = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function generateEnglishSrt(formatConfig: BroadcastGuideFormatConfig): string {
  return formatConfig.chapters
    .map((ch, idx) => {
      return [
        String(idx + 1),
        `${formatSrtTime(ch.startSec)} --> ${formatSrtTime(ch.endSec)}`,
        ch.captionEn.trim(),
        '',
      ].join('\n');
    })
    .join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getLanguageMeta(code: SupportedIndianLanguage) {
  return SUPPORTED_INDIAN_LANGUAGES.find((l) => l.code === code) || SUPPORTED_INDIAN_LANGUAGES[0];
}

function mergeWithDefaults(remote?: Partial<BroadcastGuideConfig> | null): BroadcastGuideConfig {
  if (!remote) return DEFAULT_BROADCAST_GUIDE_CONFIG;
  const mergeFormat = (fmt: BroadcastGuideFormatKey): BroadcastGuideFormatConfig => {
    const def = DEFAULT_BROADCAST_GUIDE_CONFIG.formats[fmt];
    const rem = remote.formats?.[fmt];
    if (!rem) return def;
    const mergedChapters =
      Array.isArray(rem.chapters) && rem.chapters.length > 0
        ? rem.chapters.map((ch, idx) => {
            const fallback = def.chapters[idx] || def.chapters[def.chapters.length - 1];
            return {
              ...fallback,
              ...ch,
              narrationScripts: {
                ...fallback.narrationScripts,
                ...(ch.narrationScripts || {}),
              },
            };
          })
        : def.chapters;

    return {
      ...def,
      ...rem,
      format: fmt,
      masterYoutubeId: extractYouTubeVideoId(rem.masterYoutubeId),
      languageYoutubeIds: Object.fromEntries(
        Object.entries(rem.languageYoutubeIds || {})
          .map(([k, v]) => [k, extractYouTubeVideoId(v)])
          .filter(([, v]) => Boolean(v))
      ),
      chapters: mergedChapters,
    };
  };

  return {
    ...DEFAULT_BROADCAST_GUIDE_CONFIG,
    ...remote,
    guideId: BROADCAST_GUIDE_DOC_ID,
    captionLanguage: 'en',
    formats: {
      '16:9': mergeFormat('16:9'),
      '9:16': mergeFormat('9:16'),
    },
  };
}

function readCachedConfig(): { config: BroadcastGuideConfig; fresh: boolean } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; data: Partial<BroadcastGuideConfig> };
    if (!parsed?.data) return null;
    return {
      config: mergeWithDefaults(parsed.data),
      fresh: Date.now() - (parsed.savedAt || 0) < CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
}

function writeCachedConfig(config: BroadcastGuideConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: config }));
  } catch {
    // Ignore storage quota issues
  }
}

export class BroadcastGuideService {
  private static memoryCache: BroadcastGuideConfig | null = null;

  static getInstantConfig(): BroadcastGuideConfig {
    if (this.memoryCache) return this.memoryCache;
    const cached = readCachedConfig();
    if (cached) {
      this.memoryCache = cached.config;
      return cached.config;
    }
    return DEFAULT_BROADCAST_GUIDE_CONFIG;
  }

  static async loadConfig(options?: { forceRefresh?: boolean }): Promise<BroadcastGuideConfig> {
    if (!options?.forceRefresh) {
      const cached = readCachedConfig();
      if (cached?.fresh) {
        this.memoryCache = cached.config;
        return cached.config;
      }
    }

    if (!isFirebaseConfigured || !db) {
      const fallback = this.getInstantConfig();
      this.memoryCache = fallback;
      return fallback;
    }

    try {
      const ref = doc(db, BROADCAST_GUIDE_COLLECTION, BROADCAST_GUIDE_DOC_ID);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const merged = mergeWithDefaults(snap.data() as Partial<BroadcastGuideConfig>);
        this.memoryCache = merged;
        writeCachedConfig(merged);
        return merged;
      }
    } catch {
      // Quietly fall back to cached/default config on network or offline conditions
    }

    const fallback = this.getInstantConfig();
    this.memoryCache = fallback;
    return fallback;
  }

  static async saveConfig(
    nextConfig: BroadcastGuideConfig,
    updatedByEmail?: string
  ): Promise<BroadcastGuideConfig> {
    const normalized = mergeWithDefaults({
      ...nextConfig,
      updatedAt: new Date().toISOString(),
      updatedByEmail: updatedByEmail || nextConfig.updatedByEmail,
    });

    if (isFirebaseConfigured && db) {
      const ref = doc(db, BROADCAST_GUIDE_COLLECTION, BROADCAST_GUIDE_DOC_ID);
      await setDoc(ref, sanitizeFirestore(normalized), { merge: false });
    }

    this.memoryCache = normalized;
    writeCachedConfig(normalized);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BROADCAST_GUIDE_UPDATED_EVENT, { detail: normalized }));
    }
    return normalized;
  }

  static hasAnyYouTubeVideo(config: BroadcastGuideConfig): boolean {
    const f16 = config.formats['16:9'];
    const f9 = config.formats['9:16'];
    return Boolean(
      extractYouTubeVideoId(f16.masterYoutubeId) ||
        extractYouTubeVideoId(f9.masterYoutubeId) ||
        Object.values(f16.languageYoutubeIds || {}).some((id) => Boolean(extractYouTubeVideoId(id))) ||
        Object.values(f9.languageYoutubeIds || {}).some((id) => Boolean(extractYouTubeVideoId(id)))
    );
  }
}

export function openBroadcastGuide(detail?: OpenBroadcastGuideDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenBroadcastGuideDetail>(OPEN_BROADCAST_GUIDE_EVENT, { detail }));
}
