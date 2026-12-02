/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface CategoryOption {
  value: string;
  label: string;
}

export const NEWS_CATEGORIES: CategoryOption[] = [
  { value: 'Politics', label: 'Politics' },
  { value: 'Health', label: 'Health' },
  { value: 'Sports', label: 'Sports' },
  { value: 'Cinema', label: 'Cinema & Entertainment' },
  { value: 'Crime', label: 'Crime & Law' },
  { value: 'National', label: 'National' },
  { value: 'Business & Economy', label: 'Business & Economy' },
  { value: 'Education', label: 'Education & Jobs' },
  { value: 'Agriculture', label: 'Agriculture & Rural' },
  { value: 'Science & Tech', label: 'Science & Tech' },
  { value: 'Civic & Metro', label: 'Civic & Metro' },
];

export interface LanguageOption {
  code: string;
  label: string;
}

export const NEWS_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'Telugu' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ta', label: 'Tamil' },
  { code: 'kn', label: 'Kannada' },
  { code: 'mr', label: 'Marathi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'pa', label: 'Punjabi' },
  { code: 'or', label: 'Odia' },
  { code: 'ur', label: 'Urdu' },
];

export const CUSTOM_LOCATION_OPTION = '__CUSTOM__';

/**
 * Pan-India State -> District -> Mandal / Tehsil / Sub-District Hierarchy.
 * Covers all 28 Indian States and 8 Union Territories with representative
 * mandals/taluks/blocks plus inline custom-name fallback in the composer.
 */
export const INDIA_LOCATIONS: Record<string, Record<string, string[]>> = {
  'Andhra Pradesh': {
    'Alluri Sitharama Raju': ['Paderu', 'Araku Valley', 'Chintapalli', 'Rampachodavaram', 'Maredumilli', 'Addateegala'],
    'Anakapalli': ['Anakapalli', 'Chodavaram', 'Narsipatnam', 'Yelamanchili', 'Payakaraopeta', 'Sabbavaram'],
    'Anantapuramu': ['Anantapur Urban', 'Anantapur Rural', 'Guntakal', 'Tadipatri', 'Rayadurg', 'Kalyandurg', 'Uravakonda'],
    'Annamayya': ['Rayachoti', 'Madanapalle', 'Rajampet', 'Pileru', 'Kodur', 'Lakkireddypalle'],
    'Bapatla': ['Bapatla', 'Chirala', 'Repalle', 'Addanki', 'Parchur', 'Vemuru'],
    'Chittoor': ['Chittoor', 'Nagari', 'Palamaner', 'Kuppam', 'Punganur', 'Gangadhara Nellore'],
    'Dr. B.R. Ambedkar Konaseema': ['Amalapuram', 'Kothapeta', 'Mummidivaram', 'Ramachandrapuram', 'Razole', 'Ravulapalem'],
    'East Godavari': ['Rajamahendravaram Urban', 'Rajamahendravaram Rural', 'Kovvur', 'Nidadavole', 'Rajanagaram', 'Anaparthi'],
    'Eluru': ['Eluru', 'Jangareddygudem', 'Nuzvid', 'Chintalapudi', 'Kaikaluru', 'Polavaram'],
    'Guntur': ['Guntur East', 'Guntur West', 'Mangalagiri', 'Tenali', 'Ponnur', 'Tadikonda', 'Prathipadu'],
    'Kakinada': ['Kakinada Urban', 'Kakinada Rural', 'Peddapuram', 'Pithapuram', 'Tuni', 'Prathipadu', 'Samalkot'],
    'Krishna': ['Machilipatnam', 'Gudivada', 'Avanigadda', 'Gannavaram', 'Pamarru', 'Pedana'],
    'Kurnool': ['Kurnool Urban', 'Kurnool Rural', 'Adoni', 'Yemmiganur', 'Alur', 'Pattikonda', 'Mantralayam'],
    'Nandyal': ['Nandyal', 'Allagadda', 'Atmakur', 'Banaganapalle', 'Dhone', 'Nandikotkur', 'Srisailam'],
    'NTR': ['Vijayawada Central', 'Vijayawada East', 'Vijayawada West', 'Jaggayyapeta', 'Mylavaram', 'Nandigama', 'Tiruvuru'],
    'Palnadu': ['Narasaraopet', 'Chilakaluripet', 'Sattenapalle', 'Macherla', 'Gurazala', 'Piduguralla', 'Vinukonda'],
    'Parvathipuram Manyam': ['Parvathipuram', 'Salur', 'Palakonda', 'Kurupam', 'Seethampeta'],
    'Prakasam': ['Ongole', 'Markapur', 'Giddalur', 'Kanigiri', 'Darsi', 'Kandukur', 'Podili'],
    'Sri Potti Sriramulu Nellore': ['Nellore Urban', 'Nellore Rural', 'Kavali', 'Atmakur', 'Kovur', 'Udayagiri', 'Kandukur'],
    'Sri Sathya Sai': ['Puttaparthi', 'Dharmavaram', 'Hindupur', 'Kadiri', 'Penukonda', 'Madakasira'],
    'Srikakulam': ['Srikakulam', 'Amadalavalasa', 'Tekkali', 'Palasa', 'Ichchapuram', 'Narasannapeta'],
    'Tirupati': ['Tirupati Urban', 'Tirupati Rural', 'Chandragiri', 'Srikalahasti', 'Gudur', 'Sullurpeta', 'Venkatagiri'],
    'Visakhapatnam': ['Visakhapatnam Urban', 'Bheemunipatnam', 'Gajuwaka', 'Pendurthi', 'Anandapuram', 'Seethammadhara'],
    'Vizianagaram': ['Vizianagaram', 'Bobbili', 'Cheepurupalli', 'Gajapathinagaram', 'Nellimarla', 'Srungavarapukota'],
    'West Godavari': ['Bhimavaram', 'Tadepalligudem', 'Tanuku', 'Narasapuram', 'Palakollu', 'Akividu'],
    'YSR Kadapa': ['Kadapa', 'Proddatur', 'Pulivendula', 'Jammalamadugu', 'Badvel', 'Kamalapuram', 'Mydukur'],
  },
  'Telangana': {
    'Adilabad': ['Adilabad Urban', 'Adilabad Rural', 'Boath', 'Utnoor', 'Ichoda', 'Jainad'],
    'Bhadradri Kothagudem': ['Kothagudem', 'Bhadrachalam', 'Palwancha', 'Yellandu', 'Manuguru', 'Aswapuram'],
    'Hanumakonda': ['Hanumakonda', 'Kazipet', 'Parkal', 'Hasanparthy', 'Kamalapur', 'Bheemadevarapalli'],
    'Hyderabad': ['Amberpet', 'Ameerpet', 'Asifnagar', 'Bahadurpura', 'Bandlaguda', 'Charminar', 'Khairatabad', 'Secunderabad', 'Shaikpet'],
    'Jagtial': ['Jagtial', 'Korutla', 'Metpally', 'Dharmapuri', 'Raikal', 'Mallial'],
    'Jangaon': ['Jangaon', 'Station Ghanpur', 'Palakurthi', 'Kodakandla', 'Bachannapet'],
    'Jayashankar Bhupalpally': ['Bhupalpally', 'Mahadevpur', 'Kataram', 'Chityal', 'Mutharam'],
    'Jogulamba Gadwal': ['Gadwal', 'Alampur', 'Ieeja', 'Maldakal', 'Waddepalle'],
    'Kamareddy': ['Kamareddy', 'Banswada', 'Yellareddy', 'Bichkunda', 'Domakonda'],
    'Karimnagar': ['Karimnagar Urban', 'Karimnagar Rural', 'Huzurabad', 'Choppadandi', 'Manakondur', 'Jammikunta'],
    'Khammam': ['Khammam Urban', 'Khammam Rural', 'Madhira', 'Sathupalli', 'Wyra', 'Kusumanchi', 'Tirumalayapalem'],
    'Kumuram Bheem Asifabad': ['Asifabad', 'Kagaznagar', 'Sirpur (T)', 'Kerameri', 'Jainoor'],
    'Mahabubabad': ['Mahabubabad', 'Dornakal', 'Thorrur', 'Maripeda', 'Kuravi'],
    'Mahabubnagar': ['Mahabubnagar Urban', 'Mahabubnagar Rural', 'Jadcherla', 'Devarkadra', 'Bhoothpur'],
    'Mancherial': ['Mancherial', 'Bellampalli', 'Chennur', 'Luxettipet', 'Mandamarri'],
    'Medak': ['Medak', 'Narsapur', 'Toopran', 'Ramayampet', 'Papannapet'],
    'Medchal-Malkajgiri': ['Malkajgiri', 'Kukatpally', 'Quthbullapur', 'Uppal', 'Medchal', 'Alwal', 'Ghatkesar'],
    'Mulugu': ['Mulugu', 'Eturnagaram', 'Venkatapur', 'Govindaraopet', 'Tadvai'],
    'Nagarkurnool': ['Nagarkurnool', 'Achampet', 'Kalwakurthy', 'Kollapur', 'Telkapally'],
    'Nalgonda': ['Nalgonda', 'Miryalaguda', 'Devarakonda', 'Nakrekal', 'Nagarjuna Sagar', 'Munugode'],
    'Narayanpet': ['Narayanpet', 'Makthal', 'Kosgi', 'Maddur', 'Utkoor'],
    'Nirmal': ['Nirmal', 'Bhainsa', 'Khanapur', 'Mudhole', 'Laxmanchanda'],
    'Nizamabad': ['Nizamabad North', 'Nizamabad South', 'Armoor', 'Bodhan', 'Balkonda', 'Dichpally'],
    'Peddapalli': ['Peddapalli', 'Ramagundam', 'Manthani', 'Sulthanabad', 'Dharmaram'],
    'Rajanna Sircilla': ['Sircilla', 'Vemulawada', 'Gambhiraopet', 'Yellareddypet', 'Mustabad'],
    'Rangareddy': ['Rajendranagar', 'Serilingampally', 'Shamshabad', 'Ibrahimpatnam', 'Chevella', 'Shadnagar', 'Maheshwaram'],
    'Sangareddy': ['Sangareddy', 'Patancheru', 'Zaheerabad', 'Narayankhed', 'Andole', 'Sadasivpet'],
    'Siddipet': ['Siddipet Urban', 'Siddipet Rural', 'Gajwel', 'Husnabad', 'Dubbak', 'Cherial'],
    'Suryapet': ['Suryapet', 'Kodad', 'Huzurnagar', 'Tungaturthi', 'Chivvemla'],
    'Vikarabad': ['Vikarabad', 'Tandur', 'Parigi', 'Kodangal', 'Marpalle'],
    'Wanaparthy': ['Wanaparthy', 'Kothakota', 'Pebbair', 'Atmakur', 'Gopalpeta'],
    'Warangal': ['Warangal', 'Narsampet', 'Wardhannapet', 'Geesugonda', 'Sangem'],
    'Yadadri Bhuvanagiri': ['Bhongir', 'Choutuppal', 'Alair', 'Ramannapet', 'Yadagirigutta'],
  },
  'Arunachal Pradesh': {
    'Itanagar Capital Complex': ['Itanagar', 'Naharlagun', 'Banderdewa'],
    'Tawang': ['Tawang', 'Lumla', 'Jang'],
    'East Siang': ['Pasighat', 'Ruksin', 'Mebo'],
    'Lower Subansiri': ['Ziro', 'Yachuli', 'Pistana'],
  },
  'Assam': {
    'Kamrup Metropolitan': ['Guwahati', 'Dispur', 'Sonapur', 'Azara'],
    'Dibrugarh': ['Dibrugarh East', 'Dibrugarh West', 'Chabua', 'Moran'],
    'Jorhat': ['Jorhat East', 'Jorhat West', 'Titabor', 'Teok'],
    'Cachar': ['Silchar', 'Lakhipur', 'Sonai', 'Udharbond'],
    'Nagaon': ['Nagaon', 'Kaliabor', 'Raha', 'Kampur'],
  },
  'Bihar': {
    'Patna': ['Patna Sadar', 'Danapur', 'Barh', 'Bihta', 'Phulwari Sharif'],
    'Gaya': ['Gaya Town', 'Bodh Gaya', 'Sherghati', 'Tekari'],
    'Muzaffarpur': ['Musahri', 'Kanti', 'Motipur', 'Saraiya'],
    'Bhagalpur': ['Jagdishpur', 'Nathnagar', 'Sultanganj', 'Kahalgaon'],
    'Darbhanga': ['Darbhanga Sadar', 'Bahadurpur', 'Benipur', 'Jale'],
  },
  'Chhattisgarh': {
    'Raipur': ['Raipur', 'Abhanpur', 'Arang', 'Tilda'],
    'Bilaspur': ['Bilaspur', 'Kota', 'Masturi', 'Takhatpur'],
    'Durg': ['Durg', 'Bhilai', 'Patan', 'Dhamdha'],
    'Bastar': ['Jagdalpur', 'Bastar', 'Bakawand', 'Tokapal'],
  },
  'Goa': {
    'North Goa': ['Panaji (Tiswadi)', 'Mapusa (Bardez)', 'Pernem', 'Bicholim', 'Ponda'],
    'South Goa': ['Margao (Salcete)', 'Vasco da Gama (Mormugao)', 'Quepem', 'Canacona'],
  },
  'Gujarat': {
    'Ahmedabad': ['Ahmedabad City', 'Daskroi', 'Sanand', 'Dholka', 'Viramgam'],
    'Surat': ['Surat City', 'Chorasi', 'Olpad', 'Kamrej', 'Bardoli'],
    'Vadodara': ['Vadodara City', 'Padra', 'Savli', 'Karjan', 'Dabhoi'],
    'Rajkot': ['Rajkot', 'Gondal', 'Jetpur', 'Dhoraji', 'Jasdan'],
    'Gandhinagar': ['Gandhinagar', 'Kalol', 'Dehgam', 'Mansa'],
  },
  'Haryana': {
    'Gurugram': ['Gurugram', 'Sohna', 'Pataudi', 'Manesar'],
    'Faridabad': ['Faridabad', 'Ballabgarh', 'Badkhal'],
    'Panipat': ['Panipat', 'Samalkha', 'Israna'],
    'Ambala': ['Ambala City', 'Ambala Cantt', 'Naraingarh', 'Barara'],
    'Hisar': ['Hisar', 'Hansi', 'Barwala', 'Adampur'],
  },
  'Himachal Pradesh': {
    'Shimla': ['Shimla Urban', 'Shimla Rural', 'Rohru', 'Rampur', 'Theog'],
    'Kangra': ['Dharamshala', 'Palampur', 'Kangra', 'Nurpur', 'Baijnath'],
    'Mandi': ['Mandi', 'Sundernagar', 'Jogindernagar', 'Karsog'],
    'Kullu': ['Kullu', 'Manali', 'Bhuntar', 'Banjar'],
  },
  'Jharkhand': {
    'Ranchi': ['Ranchi', 'Kanke', 'Namkum', 'Bundu', 'Ormanjhi'],
    'East Singhbhum': ['Jamshedpur (Golmuri)', 'Ghatshila', 'Potka', 'Baharagora'],
    'Dhanbad': ['Dhanbad', 'Jharia', 'Govindpur', 'Baghmara'],
    'Bokaro': ['Chas', 'Bermo', 'Gomia', 'Chandankiyari'],
  },
  'Karnataka': {
    'Bengaluru Urban': ['Bengaluru North', 'Bengaluru South', 'Bengaluru East', 'Yelahanka', 'Anekal'],
    'Mysuru': ['Mysuru', 'Nanjangud', 'Hunsur', 'T. Narasipura', 'Krishnarajanagara'],
    'Dakshina Kannada': ['Mangaluru', 'Bantwal', 'Puttur', 'Belthangady', 'Sullia'],
    'Belagavi': ['Belagavi', 'Gokak', 'Athani', 'Chikkodi', 'Bailhongal'],
    'Dharwad': ['Hubballi Urban', 'Hubballi Rural', 'Dharwad', 'Kalghatgi', 'Kundgol'],
    'Kalaburagi': ['Kalaburagi', 'Sedam', 'Chittapur', 'Aland', 'Jewargi'],
    'Ballari': ['Ballari', 'Sandur', 'Siruguppa', 'Kampli'],
    'Raichur': ['Raichur', 'Sindhanur', 'Manvi', 'Lingasugur', 'Devadurga'],
  },
  'Kerala': {
    'Thiruvananthapuram': ['Thiruvananthapuram', 'Neyyattinkara', 'Nedumangad', 'Chirayinkeezhu', 'Varkala'],
    'Ernakulam': ['Kochi', 'Kanayannur', 'Aluva', 'Paravur', 'Muvattupuzha'],
    'Kozhikode': ['Kozhikode', 'Vadakara', 'Koyilandy', 'Thamarassery'],
    'Thrissur': ['Thrissur', 'Mukundapuram', 'Chalakudy', 'Kodungallur', 'Chavakkad'],
    'Kannur': ['Kannur', 'Thalassery', 'Taliparamba', 'Iritty', 'Payyannur'],
  },
  'Madhya Pradesh': {
    'Bhopal': ['Huzur (Bhopal)', 'Berasia', 'Kolar'],
    'Indore': ['Indore', 'Mhow (Dr. Ambedkar Nagar)', 'Sanwer', 'Depalpur'],
    'Gwalior': ['Gwalior', 'Dabra', 'Bhitarwar', 'Ghatigaon'],
    'Jabalpur': ['Jabalpur', 'Sihora', 'Patan', 'Shahpura'],
    'Ujjain': ['Ujjain', 'Nagda', 'Barnagar', 'Mahidpur'],
  },
  'Maharashtra': {
    'Mumbai City': ['Mumbai Island City', 'Colaba', 'Byculla', 'Dadar'],
    'Mumbai Suburban': ['Andheri', 'Borivali', 'Kurla', 'Bandra'],
    'Pune': ['Pune City', 'Haveli', 'Baramati', 'Maval', 'Mulshi', 'Junnar'],
    'Nagpur': ['Nagpur Urban', 'Nagpur Rural', 'Kamptee', 'Hingna', 'Ramtek'],
    'Nashik': ['Nashik', 'Malegaon', 'Igatpuri', 'Sinnar', 'Niphad'],
    'Thane': ['Thane', 'Kalyan', 'Bhiwandi', 'Ulhasnagar', 'Ambernath'],
    'Chhatrapati Sambhajinagar': ['Sambhajinagar', 'Paithan', 'Gangapur', 'Kannad', 'Sillod'],
  },
  'Manipur': {
    'Imphal West': ['Lamphelpat', 'Patsoi', 'Lamsang', 'Wangoi'],
    'Imphal East': ['Porompat', 'Sawombung', 'Keirao Bitra'],
    'Thoubal': ['Thoubal', 'Lilong'],
  },
  'Meghalaya': {
    'East Khasi Hills': ['Shillong (Mylliem)', 'Mawphlang', 'Sohra (Cherrapunji)'],
    'West Garo Hills': ['Tura (Rongram)', 'Dadenggiri', 'Dalu'],
  },
  'Mizoram': {
    'Aizawl': ['Aizawl North', 'Aizawl South', 'Tlangnuam'],
    'Lunglei': ['Lunglei', 'Hnahthial', 'Lungsen'],
  },
  'Nagaland': {
    'Kohima': ['Kohima Sadar', 'Jakhama', 'Chiephobozou'],
    'Dimapur': ['Dimapur Sadar', 'Chumukedima', 'Medziphema'],
  },
  'Odisha': {
    'Khordha': ['Bhubaneswar', 'Khordha', 'Jatni', 'Banpur'],
    'Cuttack': ['Cuttack Sadar', 'Athagarh', 'Banki', 'Salipur'],
    'Ganjam': ['Berhampur', 'Chhatrapur', 'Bhanjanagar', 'Aska'],
    'Puri': ['Puri Sadar', 'Konark (Gop)', 'Nimapada', 'Pipili'],
    'Sundargarh': ['Rourkela', 'Sundargarh', 'Rajgangpur', 'Bonai'],
  },
  'Punjab': {
    'Amritsar': ['Amritsar I', 'Amritsar II', 'Ajnala', 'Baba Bakala'],
    'Ludhiana': ['Ludhiana East', 'Ludhiana West', 'Jagraon', 'Khanna', 'Samrala'],
    'Jalandhar': ['Jalandhar I', 'Jalandhar II', 'Nakodar', 'Phillaur'],
    'Patiala': ['Patiala', 'Rajpura', 'Nabha', 'Samana'],
    'SAS Nagar (Mohali)': ['Mohali', 'Kharar', 'Dera Bassi'],
  },
  'Rajasthan': {
    'Jaipur': ['Jaipur', 'Amber', 'Sanganer', 'Chomu', 'Bassi'],
    'Jodhpur': ['Jodhpur', 'Luni', 'Bilara', 'Osian'],
    'Udaipur': ['Girwa (Udaipur)', 'Mavli', 'Vallabhnagar', 'Salumber'],
    'Kota': ['Ladpura (Kota)', 'Ramganj Mandi', 'Sangod'],
    'Ajmer': ['Ajmer', 'Kishangarh', 'Beawar', 'Pushkar'],
  },
  'Sikkim': {
    'Gangtok': ['Gangtok', 'Pakyong', 'Rongli'],
    'Namchi': ['Namchi', 'Ravongla', 'Jorethang'],
  },
  'Tamil Nadu': {
    'Chennai': ['Egmore', 'Mylapore', 'Guindy', 'Velachery', 'Ambattur', 'Sholinganallur'],
    'Coimbatore': ['Coimbatore North', 'Coimbatore South', 'Pollachi', 'Mettupalayam', 'Sulur'],
    'Madurai': ['Madurai North', 'Madurai South', 'Melur', 'Thirumangalam', 'Usilampatti'],
    'Tiruchirappalli': ['Tiruchirappalli East', 'Tiruchirappalli West', 'Srirangam', 'Lalgudi'],
    'Salem': ['Salem', 'Attur', 'Mettur', 'Omalur', 'Sankari'],
    'Tirunelveli': ['Tirunelveli', 'Palayamkottai', 'Ambasamudram', 'Nanguneri'],
    'Hosur / Krishnagiri': ['Krishnagiri', 'Hosur', 'Denkanikottai', 'Pochampalli'],
  },
  'Tripura': {
    'West Tripura': ['Agartala (Sadar)', 'Mohanpur', 'Jirania'],
    'Gomati': ['Udaipur', 'Amarpur', 'Karbook'],
  },
  'Uttar Pradesh': {
    'Lucknow': ['Lucknow Sadar', 'Mohanlalganj', 'Malihabad', 'Bakshi Ka Talab'],
    'Varanasi': ['Varanasi Sadar', 'Pindra', 'Raja Talab'],
    'Kanpur Nagar': ['Kanpur Sadar', 'Bilhaur', 'Ghatampur'],
    'Agra': ['Agra', 'Fatehabad', 'Kiraoli', 'Etmadpur'],
    'Gautam Buddha Nagar': ['Noida (Dadri)', 'Jewar', 'Greater Noida'],
    'Prayagraj': ['Prayagraj Sadar', 'Phulpur', 'Soraon', 'Karchhana'],
    'Gorakhpur': ['Gorakhpur Sadar', 'Chauri Chaura', 'Sahjanwa'],
  },
  'Uttarakhand': {
    'Dehradun': ['Dehradun', 'Rishikesh', 'Vikasnagar', 'Mussoorie'],
    'Haridwar': ['Haridwar', 'Roorkee', 'Laksar'],
    'Nainital': ['Nainital', 'Haldwani', 'Ramnagar'],
  },
  'West Bengal': {
    'Kolkata': ['Kolkata Central', 'Alipore', 'Behala', 'Jadavpur'],
    'North 24 Parganas': ['Barasat', 'Barrackpore', 'Basirhat', 'Bangaon', 'Salt Lake (Bidhannagar)'],
    'Howrah': ['Howrah Sadar', 'Uluberia', 'Bally-Jagacha'],
    'Darjeeling': ['Darjeeling', 'Siliguri', 'Kurseong', 'Mirik'],
    'Purba Bardhaman': ['Bardhaman Sadar', 'Katwa', 'Kalna', 'Memari'],
  },
  // Union Territories
  'Andaman and Nicobar Islands': {
    'South Andaman': ['Port Blair', 'Ferrargunj', 'Little Andaman'],
    'Nicobar': ['Car Nicobar', 'Nancowry', 'Great Nicobar'],
  },
  'Chandigarh': {
    'Chandigarh': ['Sector 1–30 Central', 'Manimajra', 'Dhanas'],
  },
  'Dadra and Nagar Haveli and Daman and Diu': {
    'Dadra and Nagar Haveli': ['Silvassa', 'Khanvel', 'Naroli'],
    'Daman': ['Nani Daman', 'Moti Daman'],
    'Diu': ['Diu'],
  },
  'Delhi (NCT)': {
    'New Delhi': ['Chanakyapuri', 'Connaught Place', 'Vasant Vihar'],
    'Central Delhi': ['Karol Bagh', 'Civil Lines', 'Kotwali'],
    'South Delhi': ['Saket', 'Hauz Khas', 'Mehrauli'],
    'East Delhi': ['Preet Vihar', 'Mayur Vihar', 'Gandhi Nagar'],
    'West Delhi': ['Rajouri Garden', 'Patel Nagar', 'Punjabi Bagh'],
    'North West Delhi': ['Rohini', 'Saraswati Vihar', 'Kanjhawala'],
  },
  'Jammu and Kashmir': {
    'Srinagar': ['Srinagar Central', 'Shalteng', 'Pantha Chowk'],
    'Jammu': ['Jammu', 'Akhnoor', 'RS Pura', 'Bishnah'],
    'Anantnag': ['Anantnag', 'Pahalgam', 'Bijbehara'],
  },
  'Ladakh': {
    'Leh': ['Leh', 'Nubra (Diskit)', 'Khaltse'],
    'Kargil': ['Kargil', 'Zanskar (Padum)', 'Drass'],
  },
  'Lakshadweep': {
    'Lakshadweep': ['Kavaratti', 'Agatti', 'Minicoy', 'Amini'],
  },
  'Puducherry': {
    'Puducherry': ['Puducherry', 'Oulgaret', 'Villianur', 'Bahour'],
    'Karaikal': ['Karaikal', 'Thirunallar'],
  },
};

export const INDIAN_STATES = Object.keys(INDIA_LOCATIONS);

export function getDistrictsForState(state: string): string[] {
  if (!state || !INDIA_LOCATIONS[state]) return [];
  return Object.keys(INDIA_LOCATIONS[state]);
}

export function getMandalsForDistrict(state: string, district: string): string[] {
  if (!state || !district || !INDIA_LOCATIONS[state]) return [];
  return INDIA_LOCATIONS[state][district] || [];
}
