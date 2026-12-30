// Chhatrapati Sambhajinagar stops and landmarks for the ApnaRoute prototype.
// Every record below is DEMO data: place names are real, but coordinates,
// wheelchair access and source labels are sample values prepared for the
// hackathon demo. Replace them with field-verified records (dataType 'real',
// source, checkedOn) before any real-world use.
export type Tri = 'yes' | 'no' | 'unknown'
export type DataType = 'real' | 'demo'

export type Stop = {
  id: string
  name: string
  nameHi: string
  nameMr: string
  area: string
  landmark: string
  aliases: string[]
  lat: number
  lng: number
  /** Wheelchair access at this stop: only 'yes' means verified accessible. */
  wheelchair: Tri
  dataType: DataType
  source: string
  checkedOn: string
}

const DEMO = 'ApnaRoute demo data set'
const CHECKED = '2026-12-28'

const s = (
  id: string,
  name: string,
  nameHi: string,
  area: string,
  landmark: string,
  aliases: string[],
  lat: number,
  lng: number,
  wheelchair: Tri = 'unknown',
): Stop => ({
  id,
  name,
  nameHi,
  nameMr: nameHi,
  area,
  landmark,
  aliases,
  lat,
  lng,
  wheelchair,
  dataType: 'demo',
  source: DEMO,
  checkedOn: CHECKED,
})

export const STOPS: Stop[] = [
  s('railway_station', 'Railway Station', 'रेलवे स्टेशन', 'West', 'Aurangabad railway station main gate', ['station', 'railway', 'train', 'रेल्वे'], 19.878, 75.307, 'yes'),
  s('osmanpura', 'Osmanpura', 'उस्मानपुरा', 'West', 'Osmanpura water tank', ['usmanpura'], 19.878, 75.325),
  s('city_chowk', 'City Chowk', 'सिटी चौक', 'Old city', 'City Chowk market', ['city chowk'], 19.878, 75.338, 'no'),
  s('gulmandi', 'Gulmandi', 'गुलमंडी', 'Old city', 'Gulmandi clock tower', ['gul mandi'], 19.877, 75.339, 'no'),
  s('paithan_gate', 'Paithan Gate', 'पैठण गेट', 'Old city', 'Paithan Gate bus stop', ['paithan', 'paithangate'], 19.881, 75.336, 'no'),
  s('cbs', 'Central Bus Stand (CBS)', 'सेंट्रल बस स्टँड', 'Centre', 'Central Bus Stand, Kranti Chowk side', ['cbs', 'bus stand', 'central bus', 'बस स्टँड'], 19.876, 75.343, 'yes'),
  s('kranti_chowk', 'Kranti Chowk', 'क्रांती चौक', 'Centre', 'Kranti Chowk flyover', ['kranti', 'kranti chowk'], 19.881, 75.345, 'yes'),
  s('tv_centre', 'TV Centre', 'टीव्ही सेंटर', 'Centre', 'Doordarshan TV Centre', ['tv center', 'tv centre', 'doordarshan'], 19.882, 75.344, 'yes'),
  s('aurangpura', 'Aurangpura', 'औरंगपुरा', 'Centre', 'Aurangpura locality', ['aurangpura'], 19.879, 75.348, 'yes'),
  s('shivaji_nagar', 'Shivaji Nagar', 'शिवाजी नगर', 'Centre', 'Shivaji Nagar square', ['shivajinagar'], 19.88, 75.353, 'yes'),
  s('kalda_corner', 'Kalda Corner', 'कळदा कॉर्नर', 'Centre', 'Kalda Corner junction', ['kalda'], 19.884, 75.354),
  s('khadkeshwar', 'Khadkeshwar', 'खडकेश्वर', 'North', 'Khadkeshwar temple', ['khadkeshwar'], 19.886, 75.342),
  s('padegaon', 'Padegaon', 'पाडेगाव', 'North', 'Padegaon check post', ['padegaon'], 19.892, 75.345, 'no'),
  s('shahanurwadi', 'Shahanurwadi', 'शहानूरवाडी', 'North', 'Shahanurwadi village road', ['shahanur', 'shahanurwadi'], 19.905, 75.34),
  s('mgm_hospital', 'MGM Hospital', 'एमजीएम रुग्णालय', 'East', 'Government Medical College and Hospital', ['mgm', 'hospital', 'medical college', 'रुग्णालय'], 19.887, 75.357, 'yes'),
  s('jalna_road', 'Jalna Road', 'जालना रोड', 'East', 'Jalna Road Cidco corner', ['jalna'], 19.891, 75.358),
  s('iskon_corner', 'Iskon Corner', 'इस्कॉन कॉर्नर', 'East', 'Iskon Corner junction', ['iskon'], 19.893, 75.36),
  s('ulkanagari', 'Ulkanagari', 'उल्कानगरी', 'East', 'Ulkanagari colony', ['ulkangari', 'ulkanagar'], 19.885, 75.362),
  s('cidco', 'CIDCO Bus Stand', 'सिडको बस स्टँड', 'East', 'CIDCO bus stand, N-1', ['cidco', 'cidco bus stand'], 19.889, 75.366, 'yes'),
  s('mit_college', 'MIT College', 'एमआयटी कॉलेज', 'East', 'MIT campus, CIDCO', ['mit', 'mit college', 'college', 'एमआयटी'], 19.893, 75.369, 'yes'),
  s('nandanvan', 'Nandanvan Colony', 'नंदनवन कॉलनी', 'East', 'Nandanvan Colony gate', ['nandanvan'], 19.891, 75.373),
  s('priya_darshani', 'Priya Darshani Colony', 'प्रिया दर्शनी कॉलनी', 'East', 'Priya Darshani Colony', ['priya darshani'], 19.888, 75.371),
  s('deolai_chowk', 'Deolai Chowk', 'देवळाई चौक', 'Northeast', 'Deolai Chowk junction', ['deolai'], 19.899, 75.368),
  s('thakare_nagar', 'Thakare Nagar', 'ठाकरे नगर', 'Northeast', 'Thakare Nagar water tank', ['thakare'], 19.903, 75.374),
  s('pundlik_nagar', 'Pundlik Nagar', 'पुंडलिक नगर', 'Northeast', 'Pundlik Nagar road', ['pundlik'], 19.899, 75.378),
  s('chikalthana_midc', 'Chikalthana MIDC', 'चिकलठाणा एमआयडीसी', 'Industrial', 'Chikalthana MIDC main gate', ['midc', 'chikalthana', 'चिकलठाणा'], 19.897, 75.383),
  s('mukundwadi', 'Mukundwadi', 'मुकुंदवाडी', 'East', 'Mukundwadi railway halt', ['mukundwadi'], 19.883, 75.374),
  s('garkheda', 'Garkheda', 'गारखेडा', 'East', 'Garkheda Chowk', ['garkheda'], 19.876, 75.365, 'yes'),
  s('baba_petrol', 'Baba Petrol', 'बाबा पेट्रोल', 'East', 'Baba Petrol pump, Garkheda road', ['baba petrol'], 19.873, 75.368),
  s('beed_bypass', 'Beed Bypass', 'बीड बायपास', 'Southwest', 'Beed Bypass junction', ['beed', 'bypass'], 19.87, 75.358),
  s('airport', 'Aurangabad Airport', 'औरंगाबाद विमानतळ', 'South', 'Chhatrapati Sambhajinagar airport terminal', ['airport', 'flight', 'विमानतळ'], 19.863, 75.399, 'yes'),
]

export const stopById = new Map(STOPS.map((x) => [x.id, x]))

export function stopName(id: string | null | undefined, lang: 'en' | 'hi' | 'mr'): string {
  if (!id) return ''
  const st = stopById.get(id)
  if (!st) return id
  return lang === 'en' ? st.name : st.nameHi
}
