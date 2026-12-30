/* ApnaRoute demo data for the static app.
 * Loaded as a plain script so index.html works when opened directly (file://).
 * Every record carries dataType ("demo" or "real"). Real records need a source
 * and checkedOn date. All records below are DEMO records for the hackathon.
 */
(function () {
  "use strict";

  var DEMO_SOURCE = "ApnaRoute hackathon demo set";
  var CHECKED_ON = "2026-12-30";

  /* Service timetables used by stop timetables and by trip options.
   * Times are DEMO values. */
  var SERVICE = {
    R1: { mode: "bus", first: "06:00", last: "21:30", everyMin: 15, name: "R1 bus: Railway Station to MIT College" },
    R2: { mode: "bus", first: "05:45", last: "21:00", everyMin: 20, name: "R2 bus: CBS to Chikalthana MIDC" },
    R3: { mode: "bus", first: "06:30", last: "20:30", everyMin: 30, name: "R3 bus: Railway Station to Airport" },
    R4: { mode: "bus", first: "06:00", last: "22:00", everyMin: 15, name: "R4 bus: CBS to Deolai Chowk" },
    R5: { mode: "bus", first: "07:00", last: "20:00", everyMin: 40, name: "R5 bus: City Chowk to Shahanurwadi" },
    S1: { mode: "shared_auto", first: "06:30", last: "22:00", everyMin: 8, name: "S1 shared auto: Railway Station to City Chowk" },
    S2: { mode: "shared_auto", first: "06:00", last: "21:30", everyMin: 10, name: "S2 shared auto: CIDCO to Chikalthana MIDC" },
    S3: { mode: "shared_auto", first: "06:00", last: "21:30", everyMin: 10, name: "S3 shared auto (demo): Railway Station to Nandanvan" },
    S4: { mode: "shared_auto", first: "07:00", last: "20:30", everyMin: 15, name: "S4 shared auto (demo): City Chowk to Harsul" }
  };

  function timetable(routeIds) {
    return routeIds.map(function (id) {
      var s = SERVICE[id];
      return {
        route: id, mode: s.mode, first: s.first, last: s.last, everyMin: s.everyMin,
        dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON
      };
    });
  }

  function stop(id, name, nameHi, nameMr, landmark, wheelchair, routeIds) {
    return {
      id: id, name: name, nameHi: nameHi, nameMr: nameMr,
      landmark: landmark, wheelchair: wheelchair,
      timetable: timetable(routeIds),
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON
    };
  }

  /* 25 stops in Chhatrapati Sambhajinagar. Place names are real; coordinates
   * are not stored in this file, so treat all stop data as demo. */
  var stops = [
    stop("railway_station", "Railway Station", "रेलवे स्टेशन", "रेल्वे स्टेशन", "Aurangabad railway station main gate", "yes", ["R1", "R3", "S1", "S3"]),
    stop("osmanpura", "Osmanpura", "उस्मानपुरा", "उस्मानपुरा", "Osmanpura water tank", "unknown", ["R1", "R3", "S1"]),
    stop("gulmandi", "Gulmandi", "गुलमंडी", "गुलमंडी", "Gulmandi clock tower", "no", ["R5", "S1"]),
    stop("city_chowk", "City Chowk", "सिटी चौक", "सिटी चौक", "City Chowk market", "no", ["R5", "S1", "S4"]),
    stop("paithan_gate", "Paithan Gate", "पैठण गेट", "पैठण गेट", "Paithan Gate bus stop", "no", ["R5"]),
    stop("khadkeshwar", "Khadkeshwar", "खडकेश्वर", "खडकेश्वर", "Khadkeshwar temple", "no", ["R5"]),
    stop("cbs", "Central Bus Stand (CBS)", "सेंट्रल बस स्टैंड (CBS)", "सेंट्रल बस स्टँड (CBS)", "Central Bus Stand, Kranti Chowk side", "yes", ["R2", "R4"]),
    stop("kranti_chowk", "Kranti Chowk", "क्रांति चौक", "क्रांती चौक", "Kranti Chowk flyover", "yes", ["R1", "R3"]),
    stop("aurangpura", "Aurangpura", "औरंगपुरा", "औरंगपुरा", "Aurangpura locality", "yes", ["R1", "R2", "R4"]),
    stop("shivaji_nagar", "Shivaji Nagar", "शिवाजी नगर", "शिवाजी नगर", "Shivaji Nagar square", "yes", ["R1", "R2", "R4"]),
    stop("kalda_corner", "Kalda Corner", "कल्दा कॉर्नर", "कळदा कॉर्नर", "Kalda Corner junction", "unknown", ["R1", "R4"]),
    stop("mgm_hospital", "MGM Hospital", "एमजीएम अस्पताल", "एमजीएम रुग्णालय", "Government Medical College and Hospital", "yes", ["R1", "R4"]),
    stop("ulkanagari", "Ulkanagari", "उल्कानगरी", "उल्कानगरी", "Ulkanagari colony", "unknown", ["R1", "R4"]),
    stop("cidco", "CIDCO Bus Stand", "सिडको बस स्टैंड", "सिडको बस स्टँड", "CIDCO bus stand, N-1", "yes", ["R1", "R4", "S2"]),
    stop("mit_college", "MIT College", "एमआईटी कॉलेज", "एमआयटी कॉलेज", "MIT campus, CIDCO", "yes", ["R1"]),
    stop("nandanvan", "Nandanvan Colony", "नंदनवन कॉलोनी", "नंदनवन कॉलनी", "Nandanvan Colony gate", "yes", ["R2", "R4", "S2", "S3"]),
    stop("deolai_chowk", "Deolai Chowk", "देवलाई चौक", "देवळाई चौक", "Deolai Chowk junction", "yes", ["R2", "R4", "S2"]),
    stop("thakare_nagar", "Thakare Nagar", "ठाकरे नगर", "ठाकरे नगर", "Thakare Nagar water tank", "unknown", ["S2"]),
    stop("pundlik_nagar", "Pundlik Nagar", "पुंडलिक नगर", "पुंडलिक नगर", "Pundlik Nagar road", "unknown", ["S2"]),
    stop("chikalthana_midc", "Chikalthana MIDC", "चिकलठाणा एमआईडीसी", "चिकलठाणा एमआयडीसी", "Chikalthana MIDC main gate", "unknown", ["R2", "R3", "S2"]),
    stop("garkheda", "Garkheda", "गारखेड़ा", "गारखेडा", "Garkheda Chowk", "yes", ["R2", "R3"]),
    stop("mukundwadi", "Mukundwadi", "मुकुंदवाड़ी", "मुकुंदवाडी", "Mukundwadi railway halt", "unknown", ["R2", "R3"]),
    stop("airport", "Aurangabad Airport", "औरंगाबाद हवाई अड्डा", "औरंगाबाद विमानतळ", "Chhatrapati Sambhajinagar airport terminal", "yes", ["R3"]),
    stop("harsul", "Harsul", "हर्सूल", "हर्सुल", "Harsul locality", "no", ["R5", "S4"]),
    stop("shahanurwadi", "Shahanurwadi", "शहानूरवाड़ी", "शहानूरवाडी", "Shahanurwadi village road", "unknown", ["R5"])
  ];

  /* Extra search words for keyword matching (English, Hindi, Marathi). */
  var ALIASES = {
    railway_station: ["station", "railway", "train", "रेलवे", "रेल्वे", "रेलवे स्टेशन", "रेल्वे स्टेशन", "रेल्वे स्टेशन"],
    osmanpura: ["usmanpura"],
    gulmandi: ["gul mandi"],
    city_chowk: ["city chowk"],
    paithan_gate: ["paithan"],
    khadkeshwar: [],
    cbs: ["cbs", "bus stand", "central bus stand", "बस स्टैंड", "बस स्टँड"],
    kranti_chowk: ["kranti"],
    aurangpura: [],
    shivaji_nagar: ["shivaji nagar", "shivajinagar"],
    kalda_corner: ["kalda"],
    mgm_hospital: ["mgm", "hospital", "अस्पताल", "रुग्णालय"],
    ulkanagari: ["ulkangari"],
    cidco: ["cidco", "सिडको", "सिडको बस स्टैंड", "सिडको बस स्टँड"],
    mit_college: ["mit", "college", "कॉलेज", "एमआईटी", "एमआयटी"],
    nandanvan: ["nandanvan", "नंदनवन", "नंदनवन कॉलोनी", "नंदनवन कॉलनी"],
    deolai_chowk: ["deolai", "dewlai"],
    thakare_nagar: ["thakare"],
    pundlik_nagar: ["pundlik"],
    chikalthana_midc: ["midc", "chikalthana", "चिकलठाणा"],
    garkheda: [],
    mukundwadi: [],
    airport: ["airport", "flight", "एअरपोर्ट", "विमानतळ", "हवाई अड्डा", "हवाई अड्डा"],
    harsul: [],
    shahanurwadi: ["shahanur"]
  };
  stops.forEach(function (s) { s.aliases = ALIASES[s.id] || []; });

  /* 7 areas for the Nearby stops picker. Every stop is in one area. */
  var areas = [
    { id: "railway", name: "Railway Station area", nameHi: "रेलवे स्टेशन क्षेत्र", nameMr: "रेल्वे स्टेशन परिसर", stopIds: ["railway_station", "osmanpura"] },
    { id: "old_city", name: "City Chowk and old city", nameHi: "सिटी चौक और पुराना शहर", nameMr: "सिटी चौक आणि जुने शहर", stopIds: ["city_chowk", "gulmandi", "paithan_gate", "khadkeshwar"] },
    { id: "cbs", name: "CBS and Kranti Chowk area", nameHi: "सेंट्रल बस स्टैंड और क्रांति चौक क्षेत्र", nameMr: "सेंट्रल बस स्टँड आणि क्रांती चौक परिसर", stopIds: ["cbs", "kranti_chowk", "aurangpura", "shivaji_nagar"] },
    { id: "cidco", name: "CIDCO and Jalna Road area", nameHi: "सिडको और जालना रोड क्षेत्र", nameMr: "सिडको आणि जालना रोड परिसर", stopIds: ["kalda_corner", "mgm_hospital", "ulkanagari", "cidco", "mit_college", "nandanvan"] },
    { id: "midc", name: "Garkheda and Chikalthana area", nameHi: "गारखेड़ा और चिकलठाणा क्षेत्र", nameMr: "गारखेडा आणि चिकलठाणा परिसर", stopIds: ["deolai_chowk", "thakare_nagar", "pundlik_nagar", "chikalthana_midc", "garkheda", "mukundwadi"] },
    { id: "airport", name: "Airport area", nameHi: "हवाई अड्डा क्षेत्र", nameMr: "विमानतळ परिसर", stopIds: ["airport"] },
    { id: "harsul", name: "Harsul and Shahanurwadi area", nameHi: "हर्सूल और शहानूरवाड़ी क्षेत्र", nameMr: "हर्सुल आणि शहानूरवाडी परिसर", stopIds: ["harsul", "shahanurwadi"] }
  ];

  /* Leg helpers */
  function walk(from, to, minutes, meters) {
    return { mode: "walk", from: from, to: to, minutes: minutes, meters: meters };
  }
  function ride(mode, route, from, to, minutes, fare) {
    return { mode: mode, route: route, from: from, to: to, minutes: minutes, fare: fare };
  }

  /* Every option gets the demo label fields. Replace with real records later. */
  function option(o) {
    o.dataType = "demo";
    o.source = DEMO_SOURCE;
    o.checkedOn = CHECKED_ON;
    return o;
  }

  /* 6 trips, 3 hand-written options each. Minutes = sum of leg minutes
   * (leg minutes include any waiting time for that leg). */
  var trips = [
    {
      id: "t1", from: "railway_station", to: "mit_college",
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON,
      options: [
        option({
          id: "t1a", modes: ["bus", "walk"],
          legs: [ride("bus", "R1", "railway_station", "cidco", 22, 20), walk("cidco", "mit_college", 10, 708)],
          minutes: 32, fare: 20, walkingMeters: 708, transfers: 0,
          firstService: "06:00", lastService: "21:30", frequencyMin: 15,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at Railway Station and take the R1 bus towards CIDCO Bus Stand.",
            "Stay on the R1 bus for about 22 minutes and get off at CIDCO Bus Stand. Fare ₹20.",
            "Walk about 708 m to MIT College. This takes about 10 minutes.",
            "Arrive at MIT College."
          ]
        }),
        option({
          id: "t1b", modes: ["bus", "bus", "walk"],
          legs: [ride("bus", "R1", "railway_station", "shivaji_nagar", 11, 10), ride("bus", "R4", "shivaji_nagar", "cidco", 17, 10), walk("cidco", "mit_college", 10, 708)],
          minutes: 38, fare: 20, walkingMeters: 708, transfers: 1,
          firstService: "06:00", lastService: "21:30", frequencyMin: 15,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at Railway Station and take the R1 bus to Shivaji Nagar (about 11 min, ₹10).",
            "Wait about 8 minutes. Take the R4 bus to CIDCO Bus Stand (about 9 min, ₹10).",
            "Walk about 708 m to MIT College (about 10 min).",
            "Arrive at MIT College. This trip has one transfer at Shivaji Nagar."
          ]
        }),
        option({
          id: "t1c", modes: ["shared_auto", "bus"],
          legs: [ride("shared_auto", "S1", "railway_station", "osmanpura", 9, 12), ride("bus", "R1", "osmanpura", "mit_college", 24, 20)],
          minutes: 33, fare: 32, walkingMeters: 0, transfers: 1,
          firstService: "06:30", lastService: "21:30", frequencyMin: 8,
          wheelchair: "unknown", crowd: "High",
          directions: [
            "Start at Railway Station and take a shared auto (S1) to Osmanpura (about 9 min, ₹12).",
            "Wait about 4 minutes. Take the R1 bus from Osmanpura to MIT College (about 20 min, ₹20).",
            "Get off at MIT College. There is no walking on this trip.",
            "Arrive at MIT College. Shared auto access is not confirmed in the data."
          ]
        })
      ]
    },
    {
      id: "t2", from: "cbs", to: "chikalthana_midc",
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON,
      options: [
        option({
          id: "t2a", modes: ["bus"],
          legs: [ride("bus", "R2", "cbs", "chikalthana_midc", 26, 18)],
          minutes: 26, fare: 18, walkingMeters: 0, transfers: 0,
          firstService: "05:45", lastService: "21:00", frequencyMin: 20,
          wheelchair: "unknown", crowd: "Low",
          directions: [
            "Start at Central Bus Stand (CBS) and take the R2 bus towards Chikalthana MIDC.",
            "Stay on the bus for about 26 minutes. Fare ₹18.",
            "Get off at Chikalthana MIDC main gate. Arrive at Chikalthana MIDC."
          ]
        }),
        option({
          id: "t2b", modes: ["bus", "shared_auto"],
          legs: [ride("bus", "R4", "cbs", "deolai_chowk", 21, 18), ride("shared_auto", "S2", "deolai_chowk", "chikalthana_midc", 17, 19)],
          minutes: 38, fare: 37, walkingMeters: 0, transfers: 1,
          firstService: "06:00", lastService: "21:30", frequencyMin: 15,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at Central Bus Stand (CBS) and take the R4 bus to Deolai Chowk (about 21 min, ₹18).",
            "Wait about 5 minutes. Take a shared auto (S2) to Chikalthana MIDC (about 12 min, ₹19).",
            "Get off at Chikalthana MIDC main gate. Arrive at Chikalthana MIDC. Shared auto access is not confirmed."
          ]
        }),
        option({
          id: "t2c", modes: ["walk", "bus"],
          legs: [walk("cbs", "aurangpura", 10, 780), ride("bus", "R2", "aurangpura", "chikalthana_midc", 26, 14)],
          minutes: 36, fare: 14, walkingMeters: 780, transfers: 0,
          firstService: "05:45", lastService: "21:00", frequencyMin: 20,
          wheelchair: "unknown", crowd: "High",
          directions: [
            "Walk about 780 m from Central Bus Stand (CBS) to Aurangpura (about 10 minutes).",
            "Take the R2 bus from Aurangpura to Chikalthana MIDC (about 21 min ride, plus a short wait; ₹14).",
            "Get off at Chikalthana MIDC main gate. Arrive at Chikalthana MIDC."
          ]
        })
      ]
    },
    {
      id: "t3", from: "railway_station", to: "city_chowk",
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON,
      options: [
        option({
          id: "t3a", modes: ["shared_auto"],
          legs: [ride("shared_auto", "S1", "railway_station", "city_chowk", 16, 20)],
          minutes: 16, fare: 20, walkingMeters: 0, transfers: 0,
          firstService: "06:30", lastService: "22:00", frequencyMin: 8,
          wheelchair: "no", crowd: "High",
          directions: [
            "Start at Railway Station and take the S1 shared auto towards City Chowk.",
            "The ride takes about 12 minutes, plus about 4 minutes of waiting. Fare ₹20.",
            "Get off at City Chowk. City Chowk stop is not marked wheelchair accessible in the data."
          ]
        }),
        option({
          id: "t3b", modes: ["bus", "walk"],
          legs: [ride("bus", "R3", "railway_station", "kranti_chowk", 8, 10), walk("kranti_chowk", "city_chowk", 12, 900)],
          minutes: 20, fare: 10, walkingMeters: 900, transfers: 0,
          firstService: "06:30", lastService: "20:30", frequencyMin: 30,
          wheelchair: "unknown", crowd: "Low",
          directions: [
            "Start at Railway Station and take the R3 bus to Kranti Chowk (about 8 min, ₹10).",
            "Walk about 900 m from Kranti Chowk to City Chowk (about 12 minutes).",
            "Arrive at City Chowk."
          ]
        }),
        option({
          id: "t3c", modes: ["shared_auto", "walk"],
          legs: [ride("shared_auto", "S1", "railway_station", "gulmandi", 13, 16), walk("gulmandi", "city_chowk", 3, 210)],
          minutes: 16, fare: 16, walkingMeters: 210, transfers: 0,
          firstService: "06:30", lastService: "22:00", frequencyMin: 8,
          wheelchair: "no", crowd: "High",
          directions: [
            "Start at Railway Station and take the S1 shared auto to Gulmandi (about 13 min including wait, ₹16).",
            "Walk about 210 m from Gulmandi to City Chowk (about 3 minutes).",
            "Arrive at City Chowk. Gulmandi and City Chowk stops are not marked wheelchair accessible."
          ]
        })
      ]
    },
    {
      id: "t4", from: "railway_station", to: "nandanvan",
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON,
      options: [
        option({
          id: "t4a", modes: ["bus", "walk"],
          legs: [ride("bus", "R1", "railway_station", "cidco", 22, 20), walk("cidco", "nandanvan", 13, 962)],
          minutes: 35, fare: 20, walkingMeters: 962, transfers: 0,
          firstService: "06:00", lastService: "21:30", frequencyMin: 15,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at Railway Station and take the R1 bus to CIDCO Bus Stand (about 22 min, ₹20).",
            "Walk about 962 m from CIDCO Bus Stand to Nandanvan Colony (about 13 minutes). The walking path is not checked for wheelchair access.",
            "Arrive at Nandanvan Colony."
          ]
        }),
        option({
          id: "t4b", modes: ["shared_auto"],
          legs: [ride("shared_auto", "S3", "railway_station", "nandanvan", 28, 28)],
          minutes: 28, fare: 28, walkingMeters: 0, transfers: 0,
          firstService: "06:00", lastService: "21:30", frequencyMin: 10,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at Railway Station and take the S3 shared auto (demo direct service) to Nandanvan Colony.",
            "The trip takes about 28 minutes including waiting. Fare ₹28.",
            "Get off at Nandanvan Colony gate. Shared auto access is not confirmed in the data."
          ]
        }),
        option({
          id: "t4c", modes: ["bus", "bus"],
          legs: [ride("bus", "R1", "railway_station", "cidco", 22, 20), ride("bus", "R4", "cidco", "nandanvan", 12, 10)],
          minutes: 34, fare: 30, walkingMeters: 0, transfers: 1,
          firstService: "06:00", lastService: "21:30", frequencyMin: 15,
          wheelchair: "yes", crowd: "Low",
          directions: [
            "Start at Railway Station and take the R1 bus to CIDCO Bus Stand (about 22 min, ₹20).",
            "Wait about 8 minutes. Take the R4 bus from CIDCO Bus Stand to Nandanvan Colony (about 4 min, ₹10).",
            "Get off at Nandanvan Colony gate. Both buses and the stops used are marked wheelchair accessible in demo data."
          ]
        })
      ]
    },
    {
      id: "t5", from: "cbs", to: "airport",
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON,
      options: [
        option({
          id: "t5a", modes: ["bus", "bus"],
          legs: [ride("bus", "R2", "cbs", "chikalthana_midc", 26, 18), ride("bus", "R3", "chikalthana_midc", "airport", 14, 10)],
          minutes: 40, fare: 28, walkingMeters: 0, transfers: 1,
          firstService: "06:30", lastService: "20:30", frequencyMin: 20,
          wheelchair: "unknown", crowd: "Low",
          directions: [
            "Start at Central Bus Stand (CBS) and take the R2 bus to Chikalthana MIDC (about 26 min, ₹18).",
            "Wait about 8 minutes. Take the R3 bus from Chikalthana MIDC to Aurangabad Airport (about 6 min, ₹10).",
            "Get off at the airport terminal. Arrive at Aurangabad Airport."
          ]
        }),
        option({
          id: "t5b", modes: ["walk", "bus", "bus"],
          legs: [walk("cbs", "aurangpura", 10, 780), ride("bus", "R2", "aurangpura", "chikalthana_midc", 26, 14), ride("bus", "R3", "chikalthana_midc", "airport", 12, 10)],
          minutes: 48, fare: 24, walkingMeters: 780, transfers: 1,
          firstService: "06:30", lastService: "20:30", frequencyMin: 20,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Walk about 780 m from Central Bus Stand (CBS) to Aurangpura (about 10 minutes).",
            "Take the R2 bus from Aurangpura to Chikalthana MIDC (about 21 min ride, plus a short wait; ₹14).",
            "Wait about 6 minutes. Take the R3 bus from Chikalthana MIDC to Aurangabad Airport (about 6 min, ₹10).",
            "Get off at the airport terminal. Arrive at Aurangabad Airport."
          ]
        }),
        option({
          id: "t5c", modes: ["bus", "shared_auto", "bus"],
          legs: [ride("bus", "R4", "cbs", "deolai_chowk", 21, 18), ride("shared_auto", "S2", "deolai_chowk", "chikalthana_midc", 18, 19), ride("bus", "R3", "chikalthana_midc", "airport", 13, 10)],
          minutes: 52, fare: 47, walkingMeters: 0, transfers: 2,
          firstService: "06:30", lastService: "20:30", frequencyMin: 15,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at Central Bus Stand (CBS) and take the R4 bus to Deolai Chowk (about 21 min, ₹18).",
            "Wait about 6 minutes. Take a shared auto (S2) from Deolai Chowk to Chikalthana MIDC (about 12 min, ₹19).",
            "Wait about 7 minutes. Take the R3 bus from Chikalthana MIDC to Aurangabad Airport (about 6 min, ₹10).",
            "Get off at the airport terminal. This trip has two transfers."
          ]
        })
      ]
    },
    {
      id: "t6", from: "city_chowk", to: "shahanurwadi",
      dataType: "demo", source: DEMO_SOURCE, checkedOn: CHECKED_ON,
      options: [
        option({
          id: "t6a", modes: ["bus"],
          legs: [ride("bus", "R5", "city_chowk", "shahanurwadi", 27, 14)],
          minutes: 27, fare: 14, walkingMeters: 0, transfers: 0,
          firstService: "07:00", lastService: "20:00", frequencyMin: 40,
          wheelchair: "no", crowd: "Low",
          directions: [
            "Start at City Chowk and take the R5 bus towards Shahanurwadi.",
            "The R5 bus runs every 40 minutes. The trip takes about 27 minutes including waiting. Fare ₹14.",
            "Get off at Shahanurwadi. This bus and these stops are not marked wheelchair accessible in demo data."
          ]
        }),
        option({
          id: "t6b", modes: ["walk", "bus"],
          legs: [walk("city_chowk", "paithan_gate", 7, 470), ride("bus", "R5", "paithan_gate", "shahanurwadi", 25, 10)],
          minutes: 32, fare: 10, walkingMeters: 470, transfers: 0,
          firstService: "07:00", lastService: "20:00", frequencyMin: 40,
          wheelchair: "no", crowd: "Low",
          directions: [
            "Walk about 470 m from City Chowk to Paithan Gate (about 7 minutes).",
            "Take the R5 bus from Paithan Gate to Shahanurwadi (about 20 min ride, plus waiting; ₹10).",
            "Get off at Shahanurwadi. This bus and these stops are not marked wheelchair accessible."
          ]
        }),
        option({
          id: "t6c", modes: ["shared_auto", "walk"],
          legs: [ride("shared_auto", "S4", "city_chowk", "harsul", 16, 24), walk("harsul", "shahanurwadi", 4, 250)],
          minutes: 20, fare: 24, walkingMeters: 250, transfers: 0,
          firstService: "07:00", lastService: "20:30", frequencyMin: 15,
          wheelchair: "unknown", crowd: "Medium",
          directions: [
            "Start at City Chowk and take the S4 shared auto (demo service) to Harsul (about 16 min including wait, ₹24).",
            "Walk about 250 m from Harsul to Shahanurwadi (about 4 minutes).",
            "Arrive at Shahanurwadi. Shared auto access is not confirmed in the data."
          ]
        })
      ]
    }
  ];

  window.APNAROUTE_DATA = {
    meta: {
      appName: "ApnaRoute",
      tagline: "Your City. Your Route. Your Journey.",
      city: "Chhatrapati Sambhajinagar",
      dataLastChecked: CHECKED_ON,
      demoSource: DEMO_SOURCE
    },
    profiles: {
      student: { label: "Student", defaultMaxWalk: 1000, ranking: ["fare", "time"] },
      elderly: { label: "Elderly", defaultMaxWalk: 300, ranking: ["walking", "transfers"] },
      wheelchair: { label: "Wheelchair user", defaultMaxWalk: 100, ranking: ["wheelchair", "transfers", "walking"] },
      tourist: { label: "Tourist", defaultMaxWalk: 500, ranking: ["legs", "time"] }
    },
    wheelchairLabels: {
      yes: "Wheelchair accessible",
      no: "Not wheelchair accessible",
      unknown: "Access not confirmed"
    },
    crowdLabels: { Low: "Low crowd", Medium: "Medium crowd", High: "High crowd" },
    emergency: [
      { labelKey: "emergencyPolice", number: "112" },
      { labelKey: "emergencyMedical", number: "108" },
      { labelKey: "emergencyChildren", number: "1098" },
      { labelKey: "emergencyWomen", number: "181" }
    ],
    areas: areas,
    stops: stops,
    trips: trips
  };
})();
