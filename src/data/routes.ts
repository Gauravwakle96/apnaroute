// Bus routes for the ApnaRoute prototype. Every route, timing, frequency and
// bus accessibility value below is DEMO data for the hackathon demo. Replace
// with current official route and timetable information (dataType 'real',
// source, checkedOn) before real-world use.
import type { DataType, Tri } from './stops'

export type RouteStop = { stopId: string; minutes: number }
export type BusRoute = {
  id: string
  name: string
  nameHi: string
  nameMr: string
  color: string
  stops: RouteStop[]
  frequencyMin: number
  firstBus: string
  lastBus: string
  /** Whether the buses on this route have verified wheelchair access. */
  busWheelchair: Tri
  dataType: DataType
  source: string
  checkedOn: string
}

const DEMO = 'ApnaRoute demo data set'
const CHECKED = '2026-12-28'

export const ROUTES: BusRoute[] = [
  {
    id: 'r1',
    name: 'R1: Railway Station ↔ MIT College (via Jalna Road)',
    nameHi: 'R1: रेलवे स्टेशन ↔ एमआयटी कॉलेज (जालना रोड)',
    nameMr: 'R1: रेल्वे स्टेशन ↔ एमआयटी कॉलेज (जालना रोड)',
    color: '#245B45',
    stops: [
      { stopId: 'railway_station', minutes: 0 },
      { stopId: 'osmanpura', minutes: 5 },
      { stopId: 'kranti_chowk', minutes: 7 },
      { stopId: 'aurangpura', minutes: 9 },
      { stopId: 'shivaji_nagar', minutes: 11 },
      { stopId: 'kalda_corner', minutes: 13 },
      { stopId: 'mgm_hospital', minutes: 15 },
      { stopId: 'jalna_road', minutes: 17 },
      { stopId: 'ulkanagari', minutes: 19 },
      { stopId: 'cidco', minutes: 22 },
      { stopId: 'mit_college', minutes: 25 },
    ],
    frequencyMin: 15,
    firstBus: '06:00',
    lastBus: '21:30',
    busWheelchair: 'yes',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
  {
    id: 'r2',
    name: 'R2: CBS ↔ Chikalthana MIDC (via Garkheda)',
    nameHi: 'R2: सीबीएस ↔ चिकलठाणा एमआयडीसी (गारखेडा)',
    nameMr: 'R2: सीबीएस ↔ चिकलठाणा एमआयडीसी (गारखेडा)',
    color: '#2F7D5F',
    stops: [
      { stopId: 'cbs', minutes: 0 },
      { stopId: 'tv_centre', minutes: 3 },
      { stopId: 'aurangpura', minutes: 5 },
      { stopId: 'shivaji_nagar', minutes: 7 },
      { stopId: 'garkheda', minutes: 12 },
      { stopId: 'mukundwadi', minutes: 16 },
      { stopId: 'nandanvan', minutes: 19 },
      { stopId: 'deolai_chowk', minutes: 22 },
      { stopId: 'chikalthana_midc', minutes: 26 },
    ],
    frequencyMin: 20,
    firstBus: '05:45',
    lastBus: '21:00',
    busWheelchair: 'unknown',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
  {
    id: 'r3',
    name: 'R3: Railway Station ↔ Airport (via Chikalthana)',
    nameHi: 'R3: रेलवे स्टेशन ↔ विमानतळ (चिकलठाणा)',
    nameMr: 'R3: रेल्वे स्टेशन ↔ विमानतळ (चिकलठाणा)',
    color: '#3C8B6B',
    stops: [
      { stopId: 'railway_station', minutes: 0 },
      { stopId: 'osmanpura', minutes: 5 },
      { stopId: 'kranti_chowk', minutes: 7 },
      { stopId: 'tv_centre', minutes: 9 },
      { stopId: 'garkheda', minutes: 14 },
      { stopId: 'mukundwadi', minutes: 18 },
      { stopId: 'chikalthana_midc', minutes: 22 },
      { stopId: 'airport', minutes: 28 },
    ],
    frequencyMin: 30,
    firstBus: '06:30',
    lastBus: '20:30',
    busWheelchair: 'unknown',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
  {
    id: 'r4',
    name: 'R4: CBS ↔ Deolai Chowk (via MGM Hospital and CIDCO)',
    nameHi: 'R4: सीबीएस ↔ देवळाई चौक (एमजीएम व सिडको)',
    nameMr: 'R4: सीबीएस ↔ देवळाई चौक (एमजीएम व सिडको)',
    color: '#5A9E80',
    stops: [
      { stopId: 'cbs', minutes: 0 },
      { stopId: 'aurangpura', minutes: 4 },
      { stopId: 'shivaji_nagar', minutes: 6 },
      { stopId: 'kalda_corner', minutes: 8 },
      { stopId: 'mgm_hospital', minutes: 10 },
      { stopId: 'ulkanagari', minutes: 12 },
      { stopId: 'cidco', minutes: 15 },
      { stopId: 'nandanvan', minutes: 18 },
      { stopId: 'deolai_chowk', minutes: 21 },
    ],
    frequencyMin: 15,
    firstBus: '06:00',
    lastBus: '22:00',
    busWheelchair: 'yes',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
  {
    id: 'r5',
    name: 'R5: City Chowk ↔ Shahanurwadi (via Padegaon)',
    nameHi: 'R5: सिटी चौक ↔ शहानूरवाडी (पाडेगाव)',
    nameMr: 'R5: सिटी चौक ↔ शहानूरवाडी (पाडेगाव)',
    color: '#7FAE93',
    stops: [
      { stopId: 'city_chowk', minutes: 0 },
      { stopId: 'gulmandi', minutes: 2 },
      { stopId: 'paithan_gate', minutes: 5 },
      { stopId: 'khadkeshwar', minutes: 9 },
      { stopId: 'padegaon', minutes: 14 },
      { stopId: 'iskon_corner', minutes: 18 },
      { stopId: 'shahanurwadi', minutes: 26 },
    ],
    frequencyMin: 40,
    firstBus: '07:00',
    lastBus: '20:00',
    busWheelchair: 'no',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
  {
    id: 'r6',
    name: 'R6: CBS ↔ Railway Station (via City Chowk)',
    nameHi: 'R6: सीबीएस ↔ रेलवे स्टेशन (सिटी चौक)',
    nameMr: 'R6: सीबीएस ↔ रेल्वे स्टेशन (सिटी चौक)',
    color: '#1E4D3A',
    stops: [
      { stopId: 'cbs', minutes: 0 },
      { stopId: 'city_chowk', minutes: 4 },
      { stopId: 'gulmandi', minutes: 6 },
      { stopId: 'osmanpura', minutes: 10 },
      { stopId: 'railway_station', minutes: 15 },
    ],
    frequencyMin: 20,
    firstBus: '05:30',
    lastBus: '22:30',
    busWheelchair: 'unknown',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
  {
    id: 'r7',
    name: 'R7: CIDCO ↔ Chikalthana MIDC (via Deolai and Thakare Nagar)',
    nameHi: 'R7: सिडको ↔ चिकलठाणा एमआयडीसी (देवळाई व ठाकरे नगर)',
    nameMr: 'R7: सिडको ↔ चिकलठाणा एमआयडीसी (देवळाई व ठाकरे नगर)',
    color: '#8FBFA3',
    stops: [
      { stopId: 'cidco', minutes: 0 },
      { stopId: 'nandanvan', minutes: 4 },
      { stopId: 'deolai_chowk', minutes: 7 },
      { stopId: 'thakare_nagar', minutes: 11 },
      { stopId: 'pundlik_nagar', minutes: 15 },
      { stopId: 'chikalthana_midc', minutes: 19 },
    ],
    frequencyMin: 25,
    firstBus: '06:00',
    lastBus: '21:00',
    busWheelchair: 'unknown',
    dataType: 'demo',
    source: DEMO,
    checkedOn: CHECKED,
  },
]

export const routeById = new Map(ROUTES.map((r) => [r.id, r]))
