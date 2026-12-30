/**
 * State- & UT-specific major highway, coastal road, mountain pass, and bridge corridors
 * across ALL 28 Indian States and 8 Union Territories (36 entities total).
 *
 * Used in Disaster Simulation so every State Authority, District Authority, and ADMIN
 * sees real geographically accurate corridors for the respective state/UT — NEVER
 * Mangaluru roads outside Dakshina Kannada / Karnataka.
 *
 * All travel times, distances & risk ratings are illustrative demonstration data (synthetic_demo).
 */

export interface PlaceCorridor {
  id: string
  state: string
  district?: string
  name: string
  is_bridge: boolean
  distance_km: number
  travel_min: number
  risk_level: 'high' | 'moderate' | 'low'
}

export const PLACE_CORRIDORS: Record<string, PlaceCorridor[]> = {
  // === 28 STATES ===
  'Andhra Pradesh': [
    { id: 'ap-machilipatnam-nh65', state: 'Andhra Pradesh', district: 'Krishna', name: 'NH-65 Machilipatnam–Vijayawada Highway', is_bridge: false, distance_km: 68, travel_min: 85, risk_level: 'high' },
    { id: 'ap-diviseema-bridge', state: 'Andhra Pradesh', district: 'Krishna', name: 'Puligadda–Avanigadda Krishna Bridge', is_bridge: true, distance_km: 14, travel_min: 24, risk_level: 'high' },
    { id: 'ap-prakasam-barrage', state: 'Andhra Pradesh', district: 'NTR', name: 'Prakasam Barrage Bridge (Vijayawada)', is_bridge: true, distance_km: 3.5, travel_min: 11, risk_level: 'high' },
    { id: 'ap-bapatla-suryalanka', state: 'Andhra Pradesh', district: 'Bapatla', name: 'Bapatla–Suryalanka Beach Road', is_bridge: false, distance_km: 10, travel_min: 18, risk_level: 'high' },
    { id: 'ap-nizampatnam-link', state: 'Andhra Pradesh', district: 'Bapatla', name: 'Nizampatnam Harbor Relief Road', is_bridge: false, distance_km: 19, travel_min: 31, risk_level: 'high' },
    { id: 'ap-kakinada-uppada', state: 'Andhra Pradesh', district: 'Kakinada', name: 'Kakinada–Uppada Coastal Road', is_bridge: false, distance_km: 18, travel_min: 29, risk_level: 'high' },
    { id: 'ap-yanam-godavari', state: 'Andhra Pradesh', district: 'Dr. B.R. Ambedkar Konaseema', name: 'Ravulapalem–Godavari Bridge (NH-16)', is_bridge: true, distance_km: 11, travel_min: 19, risk_level: 'high' },
    { id: 'ap-vizag-bheemili', state: 'Andhra Pradesh', district: 'Visakhapatnam', name: 'Visakhapatnam–Bheemunipatnam Beach Rd', is_bridge: false, distance_km: 24, travel_min: 36, risk_level: 'moderate' },
    { id: 'ap-nellore-krishnapatnam', state: 'Andhra Pradesh', district: 'Sri Potti Sriramulu Nellore', name: 'Krishnapatnam Port–NH-16 Link', is_bridge: false, distance_km: 26, travel_min: 34, risk_level: 'moderate' },
    { id: 'ap-ponnur-tenali', state: 'Andhra Pradesh', district: 'Guntur', name: 'Ponnur–Tenali Inland Corridor', is_bridge: false, distance_km: 22, travel_min: 31, risk_level: 'low' },
  ],
  'Arunachal Pradesh': [
    { id: 'ar-dhola-sadiya', state: 'Arunachal Pradesh', district: 'Lower Dibang Valley', name: 'Bhupen Hazarika (Dhola–Sadiya) Approach', is_bridge: true, distance_km: 9.2, travel_min: 16, risk_level: 'high' },
    { id: 'ar-nh13-itanagar', state: 'Arunachal Pradesh', district: 'Papum Pare', name: 'NH-415 Itanagar–Banderdewa Highway', is_bridge: false, distance_km: 24, travel_min: 38, risk_level: 'moderate' },
    { id: 'ar-sela-tawang', state: 'Arunachal Pradesh', district: 'Tawang', name: 'NH-13 Sela Tunnel–Tawang Pass Rd', is_bridge: false, distance_km: 78, travel_min: 145, risk_level: 'high' },
    { id: 'ar-pasighat-siang', state: 'Arunachal Pradesh', district: 'East Siang', name: 'Siang River Bridge (Pasighat–Rani)', is_bridge: true, distance_km: 6.4, travel_min: 14, risk_level: 'high' },
    { id: 'ar-ziro-naharlagun', state: 'Arunachal Pradesh', district: 'Lower Subansiri', name: 'NH-13 Ziro–Potin Hill Corridor', is_bridge: false, distance_km: 42, travel_min: 74, risk_level: 'moderate' },
  ],
  Assam: [
    { id: 'as-bogibeel-bridge', state: 'Assam', district: 'Dibrugarh', name: 'Bogibeel Brahmaputra Bridge', is_bridge: true, distance_km: 4.9, travel_min: 10, risk_level: 'high' },
    { id: 'as-saraighat-bridge', state: 'Assam', district: 'Kamrup Metropolitan', name: 'Saraighat Bridge (NH-27 Guwahati)', is_bridge: true, distance_km: 3.2, travel_min: 12, risk_level: 'high' },
    { id: 'as-dhola-sadiya', state: 'Assam', district: 'Tinsukia', name: 'Bhupen Hazarika Setu (Dhola–Sadiya)', is_bridge: true, distance_km: 9.15, travel_min: 14, risk_level: 'high' },
    { id: 'as-nh27-kaziranga', state: 'Assam', district: 'Golaghat', name: 'NH-715 Kaziranga–Jorhat Relief Rd', is_bridge: false, distance_km: 62, travel_min: 88, risk_level: 'high' },
    { id: 'as-silchar-barak', state: 'Assam', district: 'Cachar', name: 'Barak River Bridge (Silchar–Badarpur)', is_bridge: true, distance_km: 26, travel_min: 42, risk_level: 'high' },
    { id: 'as-nh15-tezpur', state: 'Assam', district: 'Sonitpur', name: 'Kolia Bhomora Setu (Tezpur–Nagaon)', is_bridge: true, distance_km: 3.0, travel_min: 9, risk_level: 'moderate' },
  ],
  Bihar: [
    { id: 'br-gandhi-setu', state: 'Bihar', district: 'Patna', name: 'Mahatma Gandhi Setu (Patna–Hajipur)', is_bridge: true, distance_km: 5.75, travel_min: 15, risk_level: 'high' },
    { id: 'br-vikramshila-setu', state: 'Bihar', district: 'Bhagalpur', name: 'Vikramshila Setu (Ganga Crossing)', is_bridge: true, distance_km: 4.7, travel_min: 13, risk_level: 'high' },
    { id: 'br-kosi-mahasetu', state: 'Bihar', district: 'Supaul', name: 'Kosi Maha Setu (NH-27)', is_bridge: true, distance_km: 1.9, travel_min: 8, risk_level: 'high' },
    { id: 'br-nh27-darbhanga', state: 'Bihar', district: 'Darbhanga', name: 'NH-27 Darbhanga–Muzaffarpur Corridor', is_bridge: false, distance_km: 64, travel_min: 82, risk_level: 'high' },
    { id: 'br-rajendra-setu', state: 'Bihar', district: 'Begusarai', name: 'Rajendra Setu (Mokama–Begusarai)', is_bridge: true, distance_km: 2.0, travel_min: 9, risk_level: 'moderate' },
    { id: 'br-nh31-purnia', state: 'Bihar', district: 'Purnia', name: 'NH-31 Purnia–Katihar Relief Link', is_bridge: false, distance_km: 32, travel_min: 44, risk_level: 'moderate' },
  ],
  Chhattisgarh: [
    { id: 'cg-nh30-raipur', state: 'Chhattisgarh', district: 'Raipur', name: 'NH-30 Raipur–Dhamtari Corridor', is_bridge: false, distance_km: 72, travel_min: 86, risk_level: 'moderate' },
    { id: 'cg-mahanadi-bridge', state: 'Chhattisgarh', district: 'Janjgir-Champa', name: 'Mahanadi River Bridge (Shivrinarayan)', is_bridge: true, distance_km: 2.8, travel_min: 9, risk_level: 'high' },
    { id: 'cg-nh53-durg', state: 'Chhattisgarh', district: 'Durg', name: 'NH-53 Raipur–Durg–Bhilai Expressway', is_bridge: false, distance_km: 38, travel_min: 46, risk_level: 'low' },
    { id: 'cg-indravati-bridge', state: 'Chhattisgarh', district: 'Bastar', name: 'Indravati Bridge (Jagdalpur NH-30)', is_bridge: true, distance_km: 3.1, travel_min: 10, risk_level: 'moderate' },
    { id: 'cg-bilaspur-korba', state: 'Chhattisgarh', district: 'Bilaspur', name: 'NH-130 Bilaspur–Korba Link', is_bridge: false, distance_km: 88, travel_min: 112, risk_level: 'moderate' },
  ],
  Goa: [
    { id: 'ga-mandovi-bridge', state: 'Goa', district: 'North Goa', name: 'Atal Setu Mandovi Bridge (Panaji)', is_bridge: true, distance_km: 5.1, travel_min: 10, risk_level: 'high' },
    { id: 'ga-calangute-link', state: 'Goa', district: 'North Goa', name: 'Calangute–Mapusa Relief Road', is_bridge: false, distance_km: 11, travel_min: 19, risk_level: 'moderate' },
    { id: 'ga-zuari-bridge', state: 'Goa', district: 'South Goa', name: 'New Zuari Bridge (Vasco–Mormugao)', is_bridge: true, distance_km: 6.4, travel_min: 12, risk_level: 'high' },
    { id: 'ga-colva-margao', state: 'Goa', district: 'South Goa', name: 'Colva–Margao Coastal Corridor', is_bridge: false, distance_km: 7.5, travel_min: 15, risk_level: 'moderate' },
    { id: 'ga-palolem-nh66', state: 'Goa', district: 'South Goa', name: 'Palolem–Canacona NH-66 Link', is_bridge: false, distance_km: 13, travel_min: 21, risk_level: 'low' },
  ],
  Gujarat: [
    { id: 'gj-nh41-mandvi', state: 'Gujarat', district: 'Kutch', name: 'NH-41 Mandvi–Bhuj Corridor', is_bridge: false, distance_km: 56, travel_min: 72, risk_level: 'high' },
    { id: 'gj-mundra-port', state: 'Gujarat', district: 'Kutch', name: 'Mundra Port Approach Road', is_bridge: false, distance_km: 18, travel_min: 26, risk_level: 'high' },
    { id: 'gj-jakhau-coastal', state: 'Gujarat', district: 'Kutch', name: 'Jakhau–Naliya Coastal Road', is_bridge: false, distance_km: 24, travel_min: 38, risk_level: 'high' },
    { id: 'gj-sudarshan-setu', state: 'Gujarat', district: 'Devbhumi Dwarka', name: 'Sudarshan Setu (Okha–Beyt Dwarka)', is_bridge: true, distance_km: 4.8, travel_min: 11, risk_level: 'high' },
    { id: 'gj-dwarka-okha', state: 'Gujarat', district: 'Devbhumi Dwarka', name: 'NH-51 Dwarka–Okha Highway', is_bridge: true, distance_km: 31, travel_min: 44, risk_level: 'high' },
    { id: 'gj-veraval-somnath', state: 'Gujarat', district: 'Gir Somnath', name: 'Veraval–Somnath Coastal Bypass', is_bridge: false, distance_km: 12, travel_min: 19, risk_level: 'moderate' },
    { id: 'gj-porbandar-bypass', state: 'Gujarat', district: 'Porbandar', name: 'Porbandar Subhashnagar Link Rd', is_bridge: false, distance_km: 14, travel_min: 22, risk_level: 'high' },
    { id: 'gj-hazira-surat', state: 'Gujarat', district: 'Surat', name: 'Hazira–Surat Expressway', is_bridge: true, distance_km: 22, travel_min: 30, risk_level: 'moderate' },
    { id: 'gj-ghogha-bhavnagar', state: 'Gujarat', district: 'Bhavnagar', name: 'Bhavnagar–Ghogha Coastal Rd', is_bridge: false, distance_km: 20, travel_min: 28, risk_level: 'moderate' },
  ],
  Haryana: [
    { id: 'hr-nh44-ambala', state: 'Haryana', district: 'Ambala', name: 'NH-44 Ambala–Karnal Highway', is_bridge: false, distance_km: 74, travel_min: 78, risk_level: 'moderate' },
    { id: 'hr-yamuna-panipat', state: 'Haryana', district: 'Panipat', name: 'Yamuna Bridge (Panipat–Kairana)', is_bridge: true, distance_km: 3.4, travel_min: 10, risk_level: 'high' },
    { id: 'hr-nh48-gurugram', state: 'Haryana', district: 'Gurugram', name: 'NH-48 Gurugram–Manesar Expressway', is_bridge: false, distance_km: 28, travel_min: 35, risk_level: 'moderate' },
    { id: 'hr-kmp-expressway', state: 'Haryana', district: 'Jhajjar', name: 'KMP Western Peripheral Expressway', is_bridge: false, distance_km: 52, travel_min: 54, risk_level: 'low' },
    { id: 'hr-ghaggar-sirsa', state: 'Haryana', district: 'Sirsa', name: 'Ghaggar River Bridge (NH-9 Sirsa)', is_bridge: true, distance_km: 2.2, travel_min: 8, risk_level: 'high' },
  ],
  'Himachal Pradesh': [
    { id: 'hp-nh3-mandi', state: 'Himachal Pradesh', district: 'Mandi', name: 'NH-3 Mandi–Kullu Beas Gorge Rd', is_bridge: false, distance_km: 68, travel_min: 112, risk_level: 'high' },
    { id: 'hp-atal-tunnel', state: 'Himachal Pradesh', district: 'Lahaul and Spiti', name: 'Atal Tunnel (Rohtang–Sissu Corridor)', is_bridge: false, distance_km: 24, travel_min: 38, risk_level: 'high' },
    { id: 'hp-nh5-shimla', state: 'Himachal Pradesh', district: 'Shimla', name: 'NH-5 Parwanoo–Shimla Four-Lane', is_bridge: false, distance_km: 86, travel_min: 128, risk_level: 'high' },
    { id: 'hp-pandoh-bridge', state: 'Himachal Pradesh', district: 'Mandi', name: 'Pandoh Dam Beas Crossing Bridge', is_bridge: true, distance_km: 1.8, travel_min: 9, risk_level: 'high' },
    { id: 'hp-dharamshala-nh154', state: 'Himachal Pradesh', district: 'Kangra', name: 'NH-154 Kangra–Pathankot Relief Rd', is_bridge: false, distance_km: 56, travel_min: 78, risk_level: 'moderate' },
  ],
  Jharkhand: [
    { id: 'jh-nh33-ranchi', state: 'Jharkhand', district: 'Ranchi', name: 'NH-33 Ranchi–Jamshedpur Expressway', is_bridge: false, distance_km: 124, travel_min: 142, risk_level: 'moderate' },
    { id: 'jh-sahibganj-ganga', state: 'Jharkhand', district: 'Sahibganj', name: 'Sahibganj–Manihari Ganga Link', is_bridge: true, distance_km: 6.0, travel_min: 15, risk_level: 'high' },
    { id: 'jh-damodar-dhanbad', state: 'Jharkhand', district: 'Dhanbad', name: 'Damodar Bridge (Dhanbad–Bokaro)', is_bridge: true, distance_km: 3.1, travel_min: 10, risk_level: 'moderate' },
    { id: 'jh-nh19-giridih', state: 'Jharkhand', district: 'Giridih', name: 'NH-19 Grand Trunk Corridor', is_bridge: false, distance_km: 64, travel_min: 72, risk_level: 'low' },
    { id: 'jh-subarnarekha-jsr', state: 'Jharkhand', district: 'East Singhbhum', name: 'Subarnarekha Bridge (Jamshedpur)', is_bridge: true, distance_km: 2.5, travel_min: 9, risk_level: 'moderate' },
  ],
  Karnataka: [
    { id: 'ka-nh66-surathkal', state: 'Karnataka', district: 'Dakshina Kannada', name: 'NH-66 Mangaluru–Surathkal Corridor', is_bridge: false, distance_km: 21, travel_min: 30, risk_level: 'high' },
    { id: 'ka-netravathi-bridge', state: 'Karnataka', district: 'Dakshina Kannada', name: 'Netravathi River Bridge (Thokkottu)', is_bridge: true, distance_km: 4.5, travel_min: 11, risk_level: 'high' },
    { id: 'ka-ullal-someshwar', state: 'Karnataka', district: 'Dakshina Kannada', name: 'Ullal–Someshwar Coastal Relief Rd', is_bridge: false, distance_km: 12, travel_min: 22, risk_level: 'high' },
    { id: 'ka-nh75-shiradi', state: 'Karnataka', district: 'Dakshina Kannada', name: 'NH-75 Mangaluru–BC Road–Shiradi Link', is_bridge: false, distance_km: 34, travel_min: 48, risk_level: 'moderate' },
    { id: 'ka-udupi-malpe', state: 'Karnataka', district: 'Udupi', name: 'Malpe Harbor–Udupi–NH-66 Link', is_bridge: false, distance_km: 14, travel_min: 22, risk_level: 'high' },
    { id: 'ka-kundapura-bridge', state: 'Karnataka', district: 'Udupi', name: 'Panchagangavalli Bridge (Kundapura)', is_bridge: true, distance_km: 5.2, travel_min: 12, risk_level: 'high' },
    { id: 'ka-karwar-kali', state: 'Karnataka', district: 'Uttara Kannada', name: 'Kali River Bridge (Karwar NH-66)', is_bridge: true, distance_km: 4.8, travel_min: 10, risk_level: 'high' },
    { id: 'ka-honnavar-sharavathi', state: 'Karnataka', district: 'Uttara Kannada', name: 'Sharavathi Bridge (Honnavar)', is_bridge: true, distance_km: 3.9, travel_min: 10, risk_level: 'moderate' },
    { id: 'ka-mysuru-expressway', state: 'Karnataka', district: 'Bengaluru Urban', name: 'NH-275 Bengaluru–Mysuru Expressway', is_bridge: false, distance_km: 118, travel_min: 105, risk_level: 'low' },
  ],
  Kerala: [
    { id: 'kl-kochi-bridge', state: 'Kerala', district: 'Ernakulam', name: 'Venduruthy–Fort Kochi Bridge', is_bridge: true, distance_km: 9.2, travel_min: 20, risk_level: 'high' },
    { id: 'kl-chellanam-coastal', state: 'Kerala', district: 'Ernakulam', name: 'Chellanam Coastal Road', is_bridge: false, distance_km: 15, travel_min: 28, risk_level: 'high' },
    { id: 'kl-alappuzha-bypass', state: 'Kerala', district: 'Alappuzha', name: 'NH-66 Alappuzha Elevated Bypass', is_bridge: true, distance_km: 6.8, travel_min: 12, risk_level: 'high' },
    { id: 'kl-neendakara-bridge', state: 'Kerala', district: 'Kollam', name: 'Neendakara Harbor Bridge', is_bridge: true, distance_km: 4.5, travel_min: 11, risk_level: 'high' },
    { id: 'kl-vizhinjam-port', state: 'Kerala', district: 'Thiruvananthapuram', name: 'Vizhinjam Port Bypass Rd', is_bridge: false, distance_km: 18, travel_min: 26, risk_level: 'moderate' },
    { id: 'kl-beypore-link', state: 'Kerala', district: 'Kozhikode', name: 'Beypore–Kozhikode NH-66', is_bridge: false, distance_km: 12, travel_min: 22, risk_level: 'moderate' },
  ],
  'Madhya Pradesh': [
    { id: 'mp-nh46-bhopal', state: 'Madhya Pradesh', district: 'Bhopal', name: 'NH-46 Bhopal–Hoshangabad Corridor', is_bridge: false, distance_km: 74, travel_min: 88, risk_level: 'moderate' },
    { id: 'mp-narmada-hoshangabad', state: 'Madhya Pradesh', district: 'Narmadapuram', name: 'Narmada River Bridge (Sethani Ghat)', is_bridge: true, distance_km: 2.6, travel_min: 9, risk_level: 'high' },
    { id: 'mp-nh52-indore', state: 'Madhya Pradesh', district: 'Indore', name: 'NH-52 Indore–Dewas Bypass', is_bridge: false, distance_km: 42, travel_min: 48, risk_level: 'low' },
    { id: 'mp-jabalpur-narmada', state: 'Madhya Pradesh', district: 'Jabalpur', name: 'Bhedaghat–Tilwara Narmada Bridge', is_bridge: true, distance_km: 3.1, travel_min: 10, risk_level: 'moderate' },
    { id: 'mp-chambal-morena', state: 'Madhya Pradesh', district: 'Morena', name: 'Chambal River Bridge (NH-44 Morena)', is_bridge: true, distance_km: 2.4, travel_min: 8, risk_level: 'high' },
  ],
  Maharashtra: [
    { id: 'mh-worli-sea-link', state: 'Maharashtra', district: 'Mumbai', name: 'Bandra–Worli Sea Link', is_bridge: true, distance_km: 5.6, travel_min: 11, risk_level: 'high' },
    { id: 'mh-versova-link', state: 'Maharashtra', district: 'Mumbai', name: 'Versova–Andheri Evacuation Rd', is_bridge: false, distance_km: 8.4, travel_min: 22, risk_level: 'moderate' },
    { id: 'mh-mthl-atal', state: 'Maharashtra', district: 'Raigad', name: 'Atal Setu (MTHL) Sea Bridge', is_bridge: true, distance_km: 21.8, travel_min: 28, risk_level: 'high' },
    { id: 'mh-alibaug-pen', state: 'Maharashtra', district: 'Raigad', name: 'NH-66 Alibaug–Pen Corridor', is_bridge: false, distance_km: 28, travel_min: 45, risk_level: 'high' },
    { id: 'mh-ratnagiri-mirkar', state: 'Maharashtra', district: 'Ratnagiri', name: 'Mirkarwada–Ratnagiri Ghat Rd', is_bridge: false, distance_km: 16, travel_min: 27, risk_level: 'moderate' },
    { id: 'mh-malvan-coastal', state: 'Maharashtra', district: 'Sindhudurg', name: 'Malvan–Kudal NH-66 Connector', is_bridge: false, distance_km: 32, travel_min: 48, risk_level: 'moderate' },
  ],
  Manipur: [
    { id: 'mn-nh2-imphal', state: 'Manipur', district: 'Imphal West', name: 'NH-2 Imphal–Mao Highway', is_bridge: false, distance_km: 98, travel_min: 148, risk_level: 'high' },
    { id: 'mn-nh37-jiribam', state: 'Manipur', district: 'Jiribam', name: 'Barak Bridge (NH-37 Jiribam–Imphal)', is_bridge: true, distance_km: 5.4, travel_min: 16, risk_level: 'high' },
    { id: 'mn-bishnupur-loktak', state: 'Manipur', district: 'Bishnupur', name: 'Imphal–Moirang–Loktak Relief Rd', is_bridge: false, distance_km: 44, travel_min: 62, risk_level: 'moderate' },
    { id: 'mn-nh102-moreh', state: 'Manipur', district: 'Tengnoupal', name: 'NH-102 Imphal–Moreh Corridor', is_bridge: false, distance_km: 108, travel_min: 155, risk_level: 'moderate' },
  ],
  Meghalaya: [
    { id: 'ml-nh6-shillong', state: 'Meghalaya', district: 'East Khasi Hills', name: 'NH-6 Guwahati–Shillong Expressway', is_bridge: false, distance_km: 96, travel_min: 132, risk_level: 'high' },
    { id: 'ml-umiam-bridge', state: 'Meghalaya', district: 'Ri Bhoi', name: 'Umiam Lake Dam Bridge (NH-6)', is_bridge: true, distance_km: 2.4, travel_min: 9, risk_level: 'high' },
    { id: 'ml-sohra-road', state: 'Meghalaya', district: 'East Khasi Hills', name: 'Shillong–Sohra (Cherrapunji) Rd', is_bridge: false, distance_km: 54, travel_min: 88, risk_level: 'high' },
    { id: 'ml-nh62-tura', state: 'Meghalaya', district: 'West Garo Hills', name: 'NH-62 Tura–Dalu Relief Link', is_bridge: false, distance_km: 46, travel_min: 72, risk_level: 'moderate' },
  ],
  Mizoram: [
    { id: 'mz-nh306-aizawl', state: 'Mizoram', district: 'Aizawl', name: 'NH-306 Aizawl–Vairengte Lifeline', is_bridge: false, distance_km: 124, travel_min: 192, risk_level: 'high' },
    { id: 'mz-tlungvel-bridge', state: 'Mizoram', district: 'Aizawl', name: 'Tlawng River Bridge (Sairang)', is_bridge: true, distance_km: 2.1, travel_min: 10, risk_level: 'high' },
    { id: 'mz-lunglei-nh54', state: 'Mizoram', district: 'Lunglei', name: 'NH-54 Aizawl–Lunglei Highway', is_bridge: false, distance_km: 168, travel_min: 255, risk_level: 'moderate' },
    { id: 'mz-champhai-nh6', state: 'Mizoram', district: 'Champhai', name: 'NH-6 Seling–Champhai Relief Rd', is_bridge: false, distance_km: 142, travel_min: 215, risk_level: 'moderate' },
  ],
  Nagaland: [
    { id: 'nl-nh29-dimapur', state: 'Nagaland', district: 'Dimapur', name: 'NH-29 Dimapur–Kohima Four-Lane', is_bridge: false, distance_km: 74, travel_min: 108, risk_level: 'high' },
    { id: 'nl-dhansiri-bridge', state: 'Nagaland', district: 'Dimapur', name: 'Dhansiri River Bridge (Dimapur)', is_bridge: true, distance_km: 1.9, travel_min: 8, risk_level: 'moderate' },
    { id: 'nl-nh2-mokokchung', state: 'Nagaland', district: 'Mokokchung', name: 'NH-2 Kohima–Wokha–Mokokchung Rd', is_bridge: false, distance_km: 146, travel_min: 224, risk_level: 'moderate' },
    { id: 'nl-nh202-tuensang', state: 'Nagaland', district: 'Tuensang', name: 'NH-202 Mokokchung–Tuensang Link', is_bridge: false, distance_km: 94, travel_min: 158, risk_level: 'moderate' },
  ],
  Odisha: [
    { id: 'od-puri-nh316', state: 'Odisha', district: 'Puri', name: 'NH-316 Puri–Bhubaneswar Highway', is_bridge: false, distance_km: 60, travel_min: 72, risk_level: 'high' },
    { id: 'od-konark-marine', state: 'Odisha', district: 'Puri', name: 'Puri–Konark Marine Drive', is_bridge: false, distance_km: 35, travel_min: 50, risk_level: 'high' },
    { id: 'od-paradip-nh53', state: 'Odisha', district: 'Jagatsinghpur', name: 'NH-53 Paradip–Cuttack Corridor', is_bridge: true, distance_km: 92, travel_min: 112, risk_level: 'high' },
    { id: 'od-ersama-relief', state: 'Odisha', district: 'Jagatsinghpur', name: 'Ersama–Jagatsinghpur Relief Rd', is_bridge: false, distance_km: 27, travel_min: 44, risk_level: 'high' },
    { id: 'od-dhamra-port', state: 'Odisha', district: 'Bhadrak', name: 'Dhamra Port Evacuation Rd', is_bridge: false, distance_km: 48, travel_min: 66, risk_level: 'high' },
    { id: 'od-chandipur-balasore', state: 'Odisha', district: 'Balasore', name: 'Chandipur–Balasore Coastal Rd', is_bridge: false, distance_km: 16, travel_min: 25, risk_level: 'moderate' },
    { id: 'od-gopalpur-nh16', state: 'Odisha', district: 'Ganjam', name: 'Gopalpur–Chatrapur NH-16 Link', is_bridge: false, distance_km: 18, travel_min: 26, risk_level: 'moderate' },
    { id: 'od-kendrapara-mahanadi', state: 'Odisha', district: 'Kendrapara', name: 'Netaji Setu (Cuttack–Kendrapara)', is_bridge: true, distance_km: 2.9, travel_min: 10, risk_level: 'high' },
  ],
  Punjab: [
    { id: 'pb-sutlej-ludhiana', state: 'Punjab', district: 'Ludhiana', name: 'Sutlej River Bridge (NH-44 Phillaur)', is_bridge: true, distance_km: 3.1, travel_min: 9, risk_level: 'high' },
    { id: 'pb-beas-amritsar', state: 'Punjab', district: 'Amritsar', name: 'Beas River Bridge (NH-3 Jalandhar–Amritsar)', is_bridge: true, distance_km: 2.7, travel_min: 8, risk_level: 'moderate' },
    { id: 'pb-nh44-jalandhar', state: 'Punjab', district: 'Jalandhar', name: 'NH-44 Ludhiana–Jalandhar Highway', is_bridge: false, distance_km: 58, travel_min: 66, risk_level: 'low' },
    { id: 'pb-harike-barrage', state: 'Punjab', district: 'Tarn Taran', name: 'Harike Barrage Bridge (NH-54)', is_bridge: true, distance_km: 2.4, travel_min: 9, risk_level: 'high' },
    { id: 'pb-ravi-pathankot', state: 'Punjab', district: 'Pathankot', name: 'Madhopur Ravi Bridge (NH-44)', is_bridge: true, distance_km: 2.1, travel_min: 8, risk_level: 'moderate' },
  ],
  Rajasthan: [
    { id: 'rj-nh48-jaipur', state: 'Rajasthan', district: 'Jaipur', name: 'NH-48 Jaipur–Ajmer Expressway', is_bridge: false, distance_km: 132, travel_min: 128, risk_level: 'low' },
    { id: 'rj-luni-barmer', state: 'Rajasthan', district: 'Barmer', name: 'NH-68 Barmer–Sanchor Relief Corridor', is_bridge: true, distance_km: 112, travel_min: 124, risk_level: 'high' },
    { id: 'rj-chambal-kota', state: 'Rajasthan', district: 'Kota', name: 'Kota Hanging Bridge (Chambal NH-27)', is_bridge: true, distance_km: 1.4, travel_min: 6, risk_level: 'moderate' },
    { id: 'rj-jalore-nh325', state: 'Rajasthan', district: 'Jalore', name: 'NH-325 Jalore–Balotra Link', is_bridge: false, distance_km: 98, travel_min: 118, risk_level: 'high' },
    { id: 'rj-udaipur-nh58', state: 'Rajasthan', district: 'Udaipur', name: 'NH-58 Udaipur–Ahmedabad Corridor', is_bridge: false, distance_km: 108, travel_min: 115, risk_level: 'moderate' },
  ],
  Sikkim: [
    { id: 'sk-nh10-gangtok', state: 'Sikkim', district: 'Gangtok', name: 'NH-10 Rangpo–Gangtok Highway', is_bridge: false, distance_km: 40, travel_min: 72, risk_level: 'high' },
    { id: 'sk-teesta-chungthang', state: 'Sikkim', district: 'Mangan', name: 'Teesta River Bridge (Chungthang)', is_bridge: true, distance_km: 1.5, travel_min: 8, risk_level: 'high' },
    { id: 'sk-rangpo-bridge', state: 'Sikkim', district: 'Pakyong', name: 'Rangpo Border Bridge (Teesta–NH-10)', is_bridge: true, distance_km: 1.8, travel_min: 9, risk_level: 'high' },
    { id: 'sk-namchi-nh710', state: 'Sikkim', district: 'Namchi', name: 'NH-710 Melli–Namchi Relief Rd', is_bridge: false, distance_km: 26, travel_min: 48, risk_level: 'moderate' },
  ],
  'Tamil Nadu': [
    { id: 'tn-kasimedu-ecr', state: 'Tamil Nadu', district: 'Chennai', name: 'Ennore–Kasimedu Coastal Rd', is_bridge: false, distance_km: 11, travel_min: 24, risk_level: 'high' },
    { id: 'tn-ecr-mahab', state: 'Tamil Nadu', district: 'Chengalpattu', name: 'East Coast Road (Mahabalipuram)', is_bridge: false, distance_km: 34, travel_min: 48, risk_level: 'moderate' },
    { id: 'tn-cuddalore-silver', state: 'Tamil Nadu', district: 'Cuddalore', name: 'Cuddalore Silver Beach Causeway', is_bridge: true, distance_km: 9, travel_min: 17, risk_level: 'high' },
    { id: 'tn-nagapattinam-nh83', state: 'Tamil Nadu', district: 'Nagapattinam', name: 'Nagapattinam–Velankanni NH-83', is_bridge: false, distance_km: 14, travel_min: 22, risk_level: 'high' },
    { id: 'tn-pamban-bridge', state: 'Tamil Nadu', district: 'Ramanathapuram', name: 'Pamban Sea Bridge (Rameswaram)', is_bridge: true, distance_km: 12, travel_min: 23, risk_level: 'high' },
    { id: 'tn-thoothukudi-port', state: 'Tamil Nadu', district: 'Thoothukkudi', name: 'Thoothukudi Harbor Expressway', is_bridge: false, distance_km: 16, travel_min: 24, risk_level: 'moderate' },
  ],
  Telangana: [
    { id: 'tg-bhadrachalam-bridge', state: 'Telangana', district: 'Bhadradri Kothagudem', name: 'Bhadrachalam Godavari Bridge', is_bridge: true, distance_km: 6.2, travel_min: 13, risk_level: 'high' },
    { id: 'tg-khammam-nh30', state: 'Telangana', district: 'Khammam', name: 'Khammam–Kothagudem NH-30', is_bridge: false, distance_km: 58, travel_min: 74, risk_level: 'moderate' },
    { id: 'tg-suryapet-nh65', state: 'Telangana', district: 'Suryapet', name: 'Suryapet–Kodad NH-65', is_bridge: false, distance_km: 42, travel_min: 52, risk_level: 'moderate' },
    { id: 'tg-nalgonda-mirya', state: 'Telangana', district: 'Nalgonda', name: 'Nalgonda–Miryalaguda Corridor', is_bridge: false, distance_km: 46, travel_min: 58, risk_level: 'low' },
    { id: 'tg-hyd-orr-south', state: 'Telangana', district: 'Hyderabad', name: 'Hyderabad Outer Ring Road (South)', is_bridge: false, distance_km: 28, travel_min: 32, risk_level: 'low' },
  ],
  Tripura: [
    { id: 'tr-nh8-agartala', state: 'Tripura', district: 'West Tripura', name: 'NH-8 Agartala–Churaibari Lifeline', is_bridge: false, distance_km: 184, travel_min: 248, risk_level: 'high' },
    { id: 'tr-gomati-udaipur', state: 'Tripura', district: 'Gomati', name: 'Gomati River Bridge (Udaipur–NH-8)', is_bridge: true, distance_km: 2.3, travel_min: 8, risk_level: 'high' },
    { id: 'tr-feni-sabroom', state: 'Tripura', district: 'South Tripura', name: 'Maitri Setu (Feni Bridge, Sabroom)', is_bridge: true, distance_km: 1.9, travel_min: 7, risk_level: 'moderate' },
    { id: 'tr-khowai-link', state: 'Tripura', district: 'Khowai', name: 'Khowai–Teliamura Relief Road', is_bridge: false, distance_km: 34, travel_min: 52, risk_level: 'moderate' },
  ],
  'Uttar Pradesh': [
    { id: 'up-dand-noida', state: 'Uttar Pradesh', district: 'Gautam Buddha Nagar', name: 'Yamuna Expressway (Noida–Agra)', is_bridge: false, distance_km: 165, travel_min: 142, risk_level: 'low' },
    { id: 'up-chahlari-ghat', state: 'Uttar Pradesh', district: 'Bahraich', name: 'Chahlari Ghat Ghaghara Bridge', is_bridge: true, distance_km: 3.3, travel_min: 10, risk_level: 'high' },
    { id: 'up-naini-prayagraj', state: 'Uttar Pradesh', district: 'Prayagraj', name: 'New Yamuna Bridge (Naini, Prayagraj)', is_bridge: true, distance_km: 1.5, travel_min: 7, risk_level: 'moderate' },
    { id: 'up-malviya-varanasi', state: 'Uttar Pradesh', district: 'Varanasi', name: 'Malviya / Rajghat Ganga Bridge', is_bridge: true, distance_km: 1.8, travel_min: 8, risk_level: 'high' },
    { id: 'up-rapti-gorakhpur', state: 'Uttar Pradesh', district: 'Gorakhpur', name: 'NH-27 Gorakhpur–Basti Relief Corridor', is_bridge: false, distance_km: 68, travel_min: 78, risk_level: 'high' },
    { id: 'up-sharda-lakhimpur', state: 'Uttar Pradesh', district: 'Lakhimpur Kheri', name: 'Sharda Barrage Bridge (Lakhimpur)', is_bridge: true, distance_km: 2.1, travel_min: 9, risk_level: 'high' },
  ],
  Uttarakhand: [
    { id: 'uk-nh7-rishikesh', state: 'Uttarakhand', district: 'Dehradun', name: 'NH-7 Rishikesh–Devprayag Highway', is_bridge: false, distance_km: 72, travel_min: 118, risk_level: 'high' },
    { id: 'uk-alaknanda-srinagar', state: 'Uttarakhand', district: 'Pauri Garhwal', name: 'Alaknanda Bridge (Srinagar Garhwal)', is_bridge: true, distance_km: 1.6, travel_min: 7, risk_level: 'high' },
    { id: 'uk-dobra-chanti', state: 'Uttarakhand', district: 'Tehri Garhwal', name: 'Dobra-Chanti Tehri Lake Bridge', is_bridge: true, distance_km: 1.4, travel_min: 7, risk_level: 'moderate' },
    { id: 'uk-nh109-haldwani', state: 'Uttarakhand', district: 'Nainital', name: 'NH-109 Haldwani–Nainital Link', is_bridge: false, distance_km: 42, travel_min: 68, risk_level: 'moderate' },
    { id: 'uk-nh34-uttarkashi', state: 'Uttarakhand', district: 'Uttarkashi', name: 'NH-34 Chinyalisaur–Uttarkashi Rd', is_bridge: false, distance_km: 38, travel_min: 66, risk_level: 'high' },
  ],
  'West Bengal': [
    { id: 'wb-sagar-kakdwip', state: 'West Bengal', district: 'South 24 Parganas', name: 'Sagar Island–Kakdwip Jetty/Link Rd', is_bridge: true, distance_km: 22, travel_min: 45, risk_level: 'high' },
    { id: 'wb-nh117-diamond', state: 'West Bengal', district: 'South 24 Parganas', name: 'NH-117 Diamond Harbour Corridor', is_bridge: false, distance_km: 49, travel_min: 68, risk_level: 'high' },
    { id: 'wb-digha-contai', state: 'West Bengal', district: 'Purba Medinipur', name: 'NH-116B Digha–Contai Highway', is_bridge: false, distance_km: 38, travel_min: 52, risk_level: 'high' },
    { id: 'wb-haldia-nh116', state: 'West Bengal', district: 'Purba Medinipur', name: 'NH-116 Haldia–Kolaghat Link', is_bridge: true, distance_km: 52, travel_min: 66, risk_level: 'moderate' },
    { id: 'wb-gosaba-canning', state: 'West Bengal', district: 'South 24 Parganas', name: 'Canning–Gosaba Sundarbans Link', is_bridge: true, distance_km: 26, travel_min: 48, risk_level: 'high' },
    { id: 'wb-basirhat-hasnabad', state: 'West Bengal', district: 'North 24 Parganas', name: 'Hasnabad–Basirhat Relief Rd', is_bridge: true, distance_km: 19, travel_min: 31, risk_level: 'moderate' },
    { id: 'wb-vidyasagar-setu', state: 'West Bengal', district: 'Kolkata', name: 'Vidyasagar Setu (Second Hooghly Bridge)', is_bridge: true, distance_km: 2.8, travel_min: 9, risk_level: 'moderate' },
  ],

  // === 8 UNION TERRITORIES ===
  'Andaman and Nicobar Islands': [
    { id: 'an-atr-portblair', state: 'Andaman and Nicobar Islands', district: 'South Andaman', name: 'NH-4 Andaman Trunk Rd (Port Blair–Jirkatang)', is_bridge: false, distance_km: 40, travel_min: 68, risk_level: 'high' },
    { id: 'an-humphrey-strait', state: 'Andaman and Nicobar Islands', district: 'North and Middle Andaman', name: 'Humphrey Strait Bridge (Baratang–Middle Strait)', is_bridge: true, distance_km: 3.4, travel_min: 11, risk_level: 'high' },
    { id: 'an-chidiya-tapu', state: 'Andaman and Nicobar Islands', district: 'South Andaman', name: 'Port Blair–Chidiya Tapu Coastal Rd', is_bridge: false, distance_km: 28, travel_min: 44, risk_level: 'high' },
    { id: 'an-campbell-bay', state: 'Andaman and Nicobar Islands', district: 'Nicobar', name: 'Campbell Bay–Indira Point Relief Rd', is_bridge: false, distance_km: 36, travel_min: 62, risk_level: 'high' },
  ],
  Chandigarh: [
    { id: 'ch-madhya-marg', state: 'Chandigarh', district: 'Chandigarh', name: 'Madhya Marg–NH-5 Corridor', is_bridge: false, distance_km: 14, travel_min: 22, risk_level: 'low' },
    { id: 'ch-dakshin-marg', state: 'Chandigarh', district: 'Chandigarh', name: 'Dakshin Marg–Airport Relief Rd', is_bridge: false, distance_km: 16, travel_min: 24, risk_level: 'low' },
    { id: 'ch-sukhna-choe', state: 'Chandigarh', district: 'Chandigarh', name: 'Sukhna Choe Crossing Bridge', is_bridge: true, distance_km: 2.1, travel_min: 8, risk_level: 'moderate' },
  ],
  'Dadra and Nagar Haveli and Daman and Diu': [
    { id: 'dh-daman-ganga', state: 'Dadra and Nagar Haveli and Daman and Diu', district: 'Daman', name: 'Daman Ganga Seafront Bridge (Nani–Moti Daman)', is_bridge: true, distance_km: 1.9, travel_min: 8, risk_level: 'high' },
    { id: 'dh-diu-ghoghla', state: 'Dadra and Nagar Haveli and Daman and Diu', district: 'Diu', name: 'Diu–Ghoghla Island Bridge (NH-51)', is_bridge: true, distance_km: 2.6, travel_min: 9, risk_level: 'high' },
    { id: 'dh-silvassa-vapi', state: 'Dadra and Nagar Haveli and Daman and Diu', district: 'Dadra and Nagar Haveli', name: 'Silvassa–Vapi NH-48 Link', is_bridge: false, distance_km: 18, travel_min: 26, risk_level: 'moderate' },
  ],
  Delhi: [
    { id: 'dl-dnp-yamuna', state: 'Delhi', district: 'East Delhi', name: 'DND Flyway (Yamuna Crossing)', is_bridge: true, distance_km: 9.2, travel_min: 14, risk_level: 'moderate' },
    { id: 'dl-signature-bridge', state: 'Delhi', district: 'North East Delhi', name: 'Signature Bridge (Wazirabad Yamuna)', is_bridge: true, distance_km: 2.3, travel_min: 8, risk_level: 'high' },
    { id: 'dl-ring-road', state: 'Delhi', district: 'New Delhi', name: 'Inner Ring Road (AIIMS–ITO–Kashmere Gate)', is_bridge: false, distance_km: 22, travel_min: 34, risk_level: 'moderate' },
    { id: 'dl-nh44-gt', state: 'Delhi', district: 'North Delhi', name: 'NH-44 Mukarba Chowk–Singhu Corridor', is_bridge: false, distance_km: 18, travel_min: 26, risk_level: 'low' },
  ],
  'Jammu and Kashmir': [
    { id: 'jk-nh44-banihal', state: 'Jammu and Kashmir', district: 'Ramban', name: 'NH-44 Ramban–Banihal–Qazigund Tunnel Rd', is_bridge: false, distance_km: 58, travel_min: 92, risk_level: 'high' },
    { id: 'jk-chenab-bridge', state: 'Jammu and Kashmir', district: 'Reasi', name: 'Reasi–Chenab Valley Approach Bridge', is_bridge: true, distance_km: 4.1, travel_min: 13, risk_level: 'high' },
    { id: 'jk-tawi-jammu', state: 'Jammu and Kashmir', district: 'Jammu', name: 'Tawi River 4th Bridge (Jammu)', is_bridge: true, distance_km: 2.0, travel_min: 8, risk_level: 'moderate' },
    { id: 'jk-jhelum-srinagar', state: 'Jammu and Kashmir', district: 'Srinagar', name: 'Zero Bridge–Jhelum Bund Corridor', is_bridge: true, distance_km: 1.5, travel_min: 7, risk_level: 'high' },
  ],
  Ladakh: [
    { id: 'la-nh1-zojila', state: 'Ladakh', district: 'Kargil', name: 'NH-1 Zoji La–Drass–Kargil Corridor', is_bridge: false, distance_km: 98, travel_min: 165, risk_level: 'high' },
    { id: 'la-khardungla', state: 'Ladakh', district: 'Leh', name: 'Leh–Khardung La–Nubra Relief Rd', is_bridge: false, distance_km: 42, travel_min: 92, risk_level: 'high' },
    { id: 'la-indus-nimoo', state: 'Ladakh', district: 'Leh', name: 'Indus–Zanskar Confluence Bridge (Nimoo)', is_bridge: true, distance_km: 2.2, travel_min: 9, risk_level: 'moderate' },
  ],
  Lakshadweep: [
    { id: 'ld-kavaratti-jetty', state: 'Lakshadweep', district: 'Lakshadweep', name: 'Kavaratti Eastern Jetty–Helipad Road', is_bridge: false, distance_km: 5.4, travel_min: 12, risk_level: 'high' },
    { id: 'ld-agatti-causeway', state: 'Lakshadweep', district: 'Lakshadweep', name: 'Agatti Airport–Jetty Coastal Link', is_bridge: true, distance_km: 7.2, travel_min: 15, risk_level: 'high' },
    { id: 'ld-minicoy-north', state: 'Lakshadweep', district: 'Lakshadweep', name: 'Minicoy Lighthouse–Harbor Relief Rd', is_bridge: false, distance_km: 9.8, travel_min: 20, risk_level: 'high' },
  ],
  Puducherry: [
    { id: 'py-ecr-pondy', state: 'Puducherry', district: 'Puducherry', name: 'ECR Puducherry–Cuddalore Coastal Rd', is_bridge: false, distance_km: 22, travel_min: 34, risk_level: 'high' },
    { id: 'py-chunnambar-bridge', state: 'Puducherry', district: 'Puducherry', name: 'Chunnambar River Bridge (NH-332)', is_bridge: true, distance_km: 3.1, travel_min: 9, risk_level: 'high' },
    { id: 'py-karaikal-nh32', state: 'Puducherry', district: 'Karaikal', name: 'Karaikal Port–NH-32 Link Rd', is_bridge: false, distance_km: 14, travel_min: 22, risk_level: 'high' },
    { id: 'py-yanam-godavari', state: 'Puducherry', district: 'Yanam', name: 'Yanam–Gautami Godavari Bridge', is_bridge: true, distance_km: 4.4, travel_min: 11, risk_level: 'high' },
  ],
}

export const ALL_CORRIDOR_STATES = Object.keys(PLACE_CORRIDORS).sort()

export function getPlaceCorridors(state?: string | null, district?: string | null): PlaceCorridor[] {
  if (!state || state === 'ALL') {
    return ALL_CORRIDOR_STATES.flatMap((s) => PLACE_CORRIDORS[s] ?? [])
  }
  const list = PLACE_CORRIDORS[state] ?? []
  if (!district || district === 'ALL') return list
  const distNorm = district.trim().toLowerCase()
  const exact = list.filter((c) => (c.district ?? '').toLowerCase() === distNorm)
  // Always show district corridors when present; otherwise show the state's nearest corridors honestly
  return exact.length > 0 ? exact : list
}
