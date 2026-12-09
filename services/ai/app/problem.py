"""AI-03 problem-to-trade understanding (baseline).

A transparent multilingual lexicon classifier. It reads a household problem
written in English, Hinglish, Hindi or Marathi and suggests:

* the most likely trade (a slug from identity_v3.service_categories),
* alternative trades, the practical skills worth checking (slugs from
  onboarding.skills), symptoms and objects it recognised,
* an urgency level with reasons and safety guidance for hazards,
* a clarifying question when the text is ambiguous.

The score is a heuristic, not a calibrated probability. Every result is
advisory: the customer confirms or corrects the trade before matching.
"""

from __future__ import annotations

import re
import time
import unicodedata
from dataclasses import dataclass

from app import llm

MODEL_VERSION = 'problem-lexicon-v2'
METHOD = 'multilingual-lexicon-baseline'

TRADES = (
    'electrician',
    'plumber',
    'carpenter',
    'painter',
    'ac-technician',
    'appliance-technician',
    'mechanic',
    'mason',
)
TRADE_NAMES = {
    'electrician': ('Electrical work', 'बिजली का काम', 'विजेची कामे'),
    'plumber': ('Plumbing', 'प्लंबिंग', 'नळकाम'),
    'carpenter': ('Carpentry', 'बढ़ई का काम', 'सुतारकाम'),
    'painter': ('Painting', 'पेंटिंग', 'रंगकाम'),
    'ac-technician': ('AC servicing', 'एसी सर्विस', 'एसी सेवा'),
    'appliance-technician': ('Appliance repair', 'घरेलू उपकरण मरम्मत', 'उपकरण दुरुस्ती'),
    'mechanic': ('Vehicle repair', 'वाहन मरम्मत', 'वाहन दुरुस्ती'),
    'mason': ('Masonry', 'राजमिस्त्री का काम', 'गवंडीकाम'),
}
DEFAULT_SKILL = {
    'electrician': 'electrical-tools',
    'plumber': 'pipe-fitting',
    'carpenter': 'hinge-fitting',
    'painter': 'surface-prep',
    'ac-technician': 'filter-care',
    'appliance-technician': 'appliance-inspection',
    'mechanic': 'hand-tools',
    'mason': 'mortar-joint',
}


@dataclass(frozen=True)
class Term:
    text: str
    weight: float
    skill: str | None = None
    exact: bool = False  # whole token only (for short words such as "ac")


def t(text: str, weight: float, skill: str | None = None, exact: bool = False) -> Term:
    return Term(text, weight, skill, exact)


# Short skill aliases keep the table readable.
EI, SF = 'electrical-tools', 'switch-fitting'
PF, TW = 'pipe-fitting', 'tap-washer'
HF, WJ = 'hinge-fitting', 'wood-joint'
SP, PFN = 'surface-prep', 'paint-finish'
FC, AP = 'filter-care', 'ac-parts'
AI_, APP = 'appliance-inspection', 'appliance-parts'
TI, HT = 'tyre-inspection', 'hand-tools'
BL, MJ = 'brick-layout', 'mortar-joint'

LEXICON: dict[str, list[Term]] = {
    'electrician': [
        t('fan', 2.5, EI), t('ceiling fan', 3, EI), t('light', 1.5, EI), t('tubelight', 2.5, EI),
        t('tube light', 2.5, EI), t('bulb', 1.5, EI), t('switch', 2.5, SF), t('switchboard', 3, SF),
        t('switch board', 3, SF), t('socket', 2.5, SF), t('plug point', 2.5, SF), t('plug', 1.5, SF),
        t('wiring', 3, EI), t('wire', 2, EI), t('mcb', 3, EI, True), t('fuse', 2.5, EI),
        t('inverter', 2, EI), t('short circuit', 3, EI), t('power cut', 1.5, EI), t('power', 1.5, EI, True), t('no power', 2, EI), t('electricity', 2.5, EI),
        t('electric', 1.5, EI), t('electrical', 2, EI), t('current', 1.5, EI), t('spark', 3, EI),
        t('tripping', 2.5, EI), t('trips', 2.5, EI), t('doorbell', 2, EI), t('voltage', 2, EI),
        t('earthing', 2.5, EI), t('chandelier', 2, EI), t('pankha', 2.5, EI), t('bijli', 2.5, EI),
        t('batti', 1.5, EI), t('chingari', 3, EI),
        t('पंखा', 2.5, EI), t('पंखे', 2.5, EI), t('बिजली', 2.5, EI), t('लाइट', 1.5, EI), t('बल्ब', 1.5, EI),
        t('स्विच', 2.5, SF), t('वायरिंग', 3, EI), t('तार', 1.5, EI, True), t('करंट', 2.5, EI),
        t('शॉर्ट सर्किट', 3, EI), t('सॉकेट', 2.5, SF), t('फ्यूज', 2.5, EI), t('चिंगारी', 3, EI),
        t('वीज', 2.5, EI), t('दिवा', 1.5, EI), t('दिवे', 1.5, EI), t('बटण', 2, SF), t('ठिणगी', 3, EI),
        t('लाईट', 1.5, EI), t('शॉक', 2, EI), t('इन्व्हर्टर', 2, EI), t('इनवर्टर', 2, EI),
        # Round 2: household electrical objects.
        t('exhaust fan', 3, EI), t('exhaust', 2.5, EI), t('inverter battery', 3, EI), t('battery', 1.5, EI),
        t('ups', 3, EI, True), t('cctv', 3, EI), t('camera', 2, EI), t('door bell', 3, SF), t('doorbell', 3, SF),
        t('bell', 2, SF, True), t('extension board', 2.5, SF),
        t('एग्जॉस्ट', 3, EI), t('एग्ज़ॉस्ट', 3, EI), t('एक्झॉस्ट', 3, EI), t('फैन', 2.5, EI), t('फॅन', 2.5, EI),
        t('इन्वर्टर', 2.5, EI), t('बैटरी', 1.5, EI), t('बॅटरी', 1.5, EI), t('सीसीटीवी', 3, EI), t('कैमरा', 2, EI),
        t('बेल', 2.5, SF, True), t('घंटी', 2.5, SF),
    ],
    'plumber': [
        t('tap', 2.5, TW, True), t('taps', 2.5, TW, True), t('faucet', 2.5, TW), t('leak', 2, PF),
        t('drip', 2, TW), t('pipe', 2.5, PF), t('drain', 2.5, PF), t('blocked', 1.5, PF), t('clog', 2.5, PF),
        t('sink', 2, PF), t('toilet', 2.5, PF), t('flush', 2.5, PF), t('commode', 2.5, PF),
        t('wash basin', 2.5, PF), t('basin', 2, PF), t('shower', 2, TW), t('water tank', 2.5, PF),
        t('overflow', 2, PF), t('sewage', 2.5, PF), t('water pressure', 2.5, PF), t('no water', 2, PF),
        t('bathroom', 1, PF), t('plumbing', 3, PF), t('valve', 2, TW), t('pani', 1.5, PF, True),
        t('paani', 1.5, PF, True), t('nal', 2.5, TW, True), t('nali', 2, PF, True), t('tapak', 2, TW),
        t('नल', 2.5, TW), t('पानी', 1.5, PF), t('पाइप', 2.5, PF), t('लीक', 2, PF), t('टपक', 2, TW),
        t('नाली', 2.5, PF), t('सिंक', 2, PF), t('टॉयलेट', 2.5, PF), t('फ्लश', 2.5, PF), t('टंकी', 2, PF),
        t('नळ', 2.5, TW), t('पाणी', 1.5, PF), t('गळत', 2, PF), t('गळती', 2, PF), t('पाईप', 2.5, PF),
        t('संडास', 2.5, PF), t('बेसिन', 2, PF), t('टाकी', 2, PF), t('तुंबल', 2.5, PF), t('चोक', 2, PF),
        # Round 2: supply side (tanks, pressure, pipelines, valves). Pumps and motors are scored by PUMP_RULE.
        t('tank', 2.5, PF, True), t('tanki', 2.5, PF), t('pipeline', 3, PF), t('pipe line', 3, PF),
        t('low pressure', 3, PF), t('pressure', 2, PF), t('float valve', 3, TW), t('ball valve', 3, TW),
        t('leakage', 2, PF), t('water line', 2.5, PF),
        t('ओवरफ्लो', 2.5, PF), t('प्रेशर', 2, PF), t('वाल्व', 2.5, TW), t('व्हॉल्व', 2.5, TW), t('रिस', 2, PF, True),
        t('पाइपलाइन', 3, PF), t('पाइपलाईन', 3, PF), t('पाईपलाईन', 3, PF), t('दाब', 2, PF), t('पाण्या', 1.5, PF),
    ],
    'carpenter': [
        t('door', 2.5, HF, True), t('doors', 2.5, HF, True), t('door frame', 3, HF), t('hinge', 3, HF), t('cupboard', 2.5, HF), t('wardrobe', 2.5, HF),
        t('almirah', 2.5, HF), t('almari', 2.5, HF), t('drawer', 2.5, HF), t('shelf', 2.5, WJ),
        t('table', 1.5, WJ), t('chair', 2, WJ), t('bed', 1.5, WJ, True), t('wood', 2.5, WJ),
        t('wooden', 2.5, WJ), t('furniture', 2.5, WJ), t('latch', 2, HF), t('handle', 1.2, HF),
        t('plywood', 2.5, WJ), t('carpenter', 3, WJ), t('darwaza', 2.5, HF), t('darwaja', 2.5, HF),
        t('kabat', 2.5, HF), t('window frame', 2, WJ), t('sofa', 1.5, WJ),
        t('दरवाज़ा', 2.5, HF), t('दरवाजा', 2.5, HF), t('दरवाजे', 2.5, HF), t('कब्जा', 3, HF),
        t('अलमारी', 2.5, HF), t('दराज', 2.5, HF), t('लकड़ी', 2.5, WJ), t('फर्नीचर', 2.5, WJ),
        t('कुर्सी', 2, WJ), t('मेज', 1.5, WJ), t('दार', 2, HF, True), t('दाराचा', 2, HF), t('दाराची', 2, HF),
        t('कपाट', 2.5, HF), t('बिजागरी', 3, HF), t('लाकूड', 2.5, WJ), t('लाकडी', 2.5, WJ),
        t('खुर्ची', 2, WJ), t('फर्निचर', 2.5, WJ),
        # Round 2.
        t('termite', 3, WJ), t('deemak', 3, WJ), t('sofa', 2.5, WJ), t('plank', 2.5, WJ), t('bed frame', 3, WJ),
        t('mattress', 1.5, WJ), t('cot', 2, WJ, True), t('palang', 2.5, WJ),
        t('दीमक', 3, WJ), t('वाळवी', 3, WJ), t('सोफ', 2.5, WJ), t('पलंग', 2.5, WJ), t('तख्त', 2, WJ),
    ],
    'painter': [
        t('paint', 3, PFN), t('painting', 3, PFN), t('repaint', 3, PFN), t('colour', 1.5, PFN),
        t('color', 1.5, PFN), t('wall', 1.2, SP), t('damp', 2, SP), t('seepage', 1.5, SP),
        t('peeling', 2.5, SP), t('putty', 2.5, SP), t('primer', 2.5, SP), t('texture', 2, PFN),
        t('polish', 2, PFN), t('whitewash', 3, PFN), t('distemper', 3, PFN), t('rang', 2.5, PFN, True),
        t('painter', 3, PFN),
        t('पेंट', 3, PFN), t('रंग', 2.5, PFN), t('दीवार', 1.2, SP), t('पुताई', 3, PFN), t('सीलन', 2, SP),
        t('रंगकाम', 3, PFN), t('भिंत', 1.2, SP), t('ओल', 2, SP, True), t('पोपडे', 2.5, SP),
    ],
    'ac-technician': [
        t('ac', 3, FC, True), t('a.c', 3, FC), t('air conditioner', 3.5, FC), t('aircon', 3, FC),
        t('split ac', 3.5, FC), t('window ac', 3.5, FC), t('cooling', 2, FC), t('not cooling', 2.5, FC),
        t('gas refill', 2.5, AP), t('gas filling', 2.5, AP), t('gas charging', 2.5, AP),
        t('compressor', 2, AP), t('outdoor unit', 2.5, AP), t('indoor unit', 2.5, AP), t('filter', 1.5, FC),
        t('thanda', 2, FC), t('thandi hawa', 2.5, FC), t('servicing', 1, FC),
        t('एसी', 3, FC), t('ठंडा', 2, FC), t('ठंडी हवा', 2.5, FC), t('कूलिंग', 2.5, FC),
        t('थंड', 2, FC), t('थंडावा', 2.5, FC), t('गार हवा', 2.5, FC),
        # Round 2: spellings.
        t('aircondition', 3.5, FC), t('air condition', 3.5, FC), t('air-condition', 3.5, FC),
    ],
    'appliance-technician': [
        t('fridge', 3.5, AI_), t('refrigerator', 3.5, AI_), t('washing machine', 3.5, AI_),
        t('washer', 2.5, AI_), t('microwave', 3, AI_), t('oven', 2.5, AI_), t('geyser', 3, AI_),
        t('water heater', 3, AI_), t('mixer', 3, APP), t('grinder', 2.5, APP), t('ro', 2.5, AI_, True),
        t('water purifier', 3, AI_), t('purifier', 2.5, AI_), t('dishwasher', 3, AI_), t('chimney', 2.5, AI_),
        t('induction', 2.5, APP), t('iron', 1.5, APP, True), t('tv', 2, AI_, True), t('television', 2, AI_),
        t('freezer', 2.5, AI_), t('appliance', 2.5, AI_), t('drum', 1.5, APP), t('spin', 1.5, APP),
        t('फ्रिज', 3.5, AI_), t('फ्रीज', 3.5, AI_), t('वॉशिंग मशीन', 3.5, AI_), t('मशीन', 2, AI_),
        t('गीजर', 3, AI_), t('गिझर', 3, AI_), t('माइक्रोवेव', 3, AI_), t('मिक्सर', 3, APP),
        # Round 2: kitchen and water appliances, common misspellings.
        t('frig', 3.5, AI_), t('fridg', 3.5, AI_), t('washingmachine', 3.5, AI_), t('washing', 2.5, AI_), t('r.o', 3, AI_),
        t('ro purifier', 3.5, AI_), t('gas stove', 3.5, APP), t('stove', 3, APP), t('burner', 3, APP),
        t('hob', 2.5, APP, True), t('chulha', 3, APP), t('chulhe', 3, APP), t('geysar', 3, AI_), t('gyser', 3, AI_),
        t('आरओ', 3, AI_), t('प्यूरीफायर', 3, AI_), t('चिमनी', 3, AI_), t('चिमणी', 3, AI_), t('चूल्ह', 3, APP),
        t('बर्नर', 3, APP), t('शेगडी', 3, APP), t('गीज़र', 3, AI_), t('वॉशिंग', 3, AI_), t('फ्रिज', 3.5, AI_),
    ],
    'mechanic': [
        t('bike', 3, HT), t('motorcycle', 3, HT), t('scooter', 3, HT), t('scooty', 3, HT),
        t('car', 3, HT, True), t('vehicle', 3, HT), t('tyre', 3, TI), t('tire', 3, TI),
        t('puncture', 3, TI), t('brake', 2.5, HT), t('engine', 2.5, HT), t('clutch', 2.5, HT),
        t('chain', 1.5, HT), t('self start', 2.5, HT), t('kick', 2, HT), t('gaadi', 3, HT),
        t('gadi', 3, HT, True), t('oil change', 2.5, HT), t('mileage', 2, HT), t('headlight', 1.5, HT),
        t('mechanic', 3, HT),
        t('गाड़ी', 3, HT), t('गाडी', 3, HT), t('बाइक', 3, HT), t('स्कूटर', 3, HT), t('टायर', 3, TI),
        t('पंक्चर', 3, TI), t('ब्रेक', 2.5, HT), t('इंजन', 2.5, HT), t('दुचाकी', 3, HT), t('इंजिन', 2.5, HT),
        # Round 2.
        t('activa', 3, HT), t('splendor', 3, HT), t('bullet', 2, HT, True), t('kick start', 2.5, HT),
        t('स्कूटी', 3, HT), t('चाक', 2, TI, True), t('चाकाला', 2, TI), t('मोटरसायकल', 3, HT), t('मोटरसाइकिल', 3, HT),
    ],
    'mason': [
        t('brick', 3, BL), t('crack', 2.5, MJ), t('plaster', 3, MJ), t('tile', 2.5, MJ), t('flooring', 2.5, MJ),
        t('floor', 1.2, MJ, True), t('cement', 3, MJ), t('concrete', 2.5, MJ), t('masonry', 3, BL),
        t('mason', 3, BL), t('waterproofing', 2.5, MJ), t('construction', 2.5, BL), t('compound wall', 3, BL),
        t('grout', 3, MJ), t('chipped', 1.5, MJ),
        t('ईंट', 3, BL), t('प्लास्टर', 3, MJ), t('टाइल', 2.5, MJ), t('दरार', 2.5, MJ), t('सीमेंट', 3, MJ),
        t('फर्श', 2, MJ), t('वीट', 3, BL), t('विटा', 3, BL), t('फरशी', 2.5, MJ), t('तडा', 2.5, MJ),
        t('तडे', 2.5, MJ), t('सिमेंट', 3, MJ),
        # Round 2: roof and terrace seepage is waterproofing work.
        t('roof', 2, MJ), t('terrace', 2, MJ), t('chhat', 2.5, MJ, True), t('chhath', 2.5, MJ, True),
        t('seepage', 2, MJ), t('छत', 2.5, MJ), t('गच्ची', 2.5, MJ), t('सीलन', 2, MJ), t('ओल', 2, MJ, True),
    ],
}

# Water motors and pumps. "Motor not working" in an Indian home almost always means the
# water pump, so plumbing leads and electrical work is offered as the alternative, with a
# question that separates the two. The rule stays off when another object explains the
# motor (a fan, washing machine, mixer, vehicle or AC).
PUMP_TOKENS = ('motor', 'motors', 'motar', 'motaar', 'pump', 'pumps', 'submersible', 'borewell', 'borwell',
               'tullu', 'monoblock', 'winding', 'starter', 'capacitor', 'मोटर', 'मोटार', 'मोटारी', 'पंप', 'बोरवेल',
               'बोअरवेल', 'बोरवेलचा', 'बोअरवेलचा', 'बोरिंग', 'वाइंडिंग', 'वाइंडींग', 'स्टार्टर', 'कैपेसिटर', 'कॅपॅसिटर')
PUMP_PHRASES = ('water motor', 'bore well', 'motor pump', 'pani ki motor', 'पाण्याची मोटर', 'पानी की मोटर')
ELECTRIC_OBJECTS = frozenset(('fan', 'ceiling fan', 'exhaust fan', 'exhaust', 'pankha', 'tubelight', 'tube light', 'bulb',
                              'light', 'switchboard', 'switch board', 'inverter', 'inverter battery', 'ups', 'cctv',
                              'doorbell', 'door bell', 'पंखा', 'पंखे', 'फैन', 'फॅन', 'एग्जॉस्ट', 'एक्झॉस्ट', 'लाइट',
                              'लाईट', 'बल्ब', 'इन्व्हर्टर', 'इनवर्टर', 'इन्वर्टर'))
PUMP_SKILLS = {'plumber': PF, 'electrician': EI}
# Shown as quick-pick chips when the text gives little to go on (most requested first).
POPULAR = ('electrician', 'plumber', 'appliance-technician', 'ac-technician', 'carpenter', 'mechanic', 'painter', 'mason')

# The skill slugs each trade may return (a local LLM answer is checked against these).
SKILLS_BY_TRADE: dict[str, tuple[str, ...]] = {
    trade: tuple(sorted({term.skill for term in LEXICON[trade] if term.skill} | {DEFAULT_SKILL[trade]}))
    for trade in TRADES
}
LLM_CONFIDENCE = 0.5

SYMPTOMS: list[tuple[str, tuple[str, ...]]] = [
    ('not working', ('not working', 'stopped working', 'dead', 'band ho', 'nahi chal', 'kaam nahi', 'नहीं चल',
                     'बंद हो', 'चालत नाही', 'बंद पड', 'काम करत नाही', 'not turning on', 'not starting', "won't start")),
    ('not cooling', ('not cooling', 'no cooling', 'cooling nahi', 'thanda nahi', 'ठंडा नहीं', 'थंड होत नाही',
                     'गार होत नाही', 'warm air', 'hot air')),
    ('leaking', ('leak', 'drip', 'tapak', 'टपक', 'लीक', 'गळत', 'गळती', 'seep', 'सीलन', 'overflow')),
    ('noise', ('noise', 'sound', 'grinding', 'rattl', 'awaaz', 'awaz', 'आवाज', 'आवाज़', 'आवाज़', 'squeak', 'buzz')),
    ('sparking', ('spark', 'chingari', 'चिंगारी', 'ठिणगी')),
    ('burning smell', ('burning smell', 'smell of burning', 'jalne ki', 'जलने की', 'जळण्याचा वास', 'smoke', 'धुआ', 'धूर')),
    ('tripping', ('tripping', 'trips', 'trip ho', 'mcb trip')),
    ('blocked', ('block', 'clog', 'choke', 'jam', 'चोक', 'तुंबल', 'जाम')),
    ('broken', ('broken', 'broke', 'toot', 'tuta', 'टूट', 'तुटल', 'damage')),
    ('stuck', ('stuck', 'jammed', 'atak', 'अटक', 'not closing', 'not opening', 'band nahi', 'बंद नहीं', 'बंद होत नाही')),
    ('cracks', ('crack', 'दरार', 'तडा', 'तडे')),
    ('peeling', ('peel', 'flak', 'पोपडे', 'उखड')),
    ('heating issue', ('not heating', 'garam nahi', 'गरम नहीं', 'गरम होत नाही', 'overheat')),
    ('flat tyre', ('puncture', 'flat tyre', 'flat tire', 'पंक्चर')),
]

HAZARDS: list[tuple[str, tuple[str, ...]]] = [
    ('electrical', ('spark', 'sparking', 'short circuit', 'shock', 'current lag', 'current maar', 'live wire',
                    'chingari', 'करंट', 'चिंगारी', 'शॉक', 'ठिणगी', 'शॉर्ट सर्किट')),
    ('fire', ('smoke', 'fire', 'burning smell', 'smell of burning', 'jalne ki', 'dhuan', 'धुआँ', 'धुआं', 'आग',
              'जलने की', 'धूर', 'जळण्याचा', 'melting')),
    ('gas', ('gas leak', 'gas smell', 'lpg', 'cylinder leak', 'gas ki smell', 'गैस लीक', 'गैस की गंध',
             'गॅस गळती', 'गॅसचा वास')),
    ('water', ('flood', 'flooding', 'water everywhere', 'pipe burst', 'burst', 'bhar gaya', 'भर गया', 'पाणी साचले', 'फुटली', 'फुटला',
               'water near switch', 'water in switch')),
]
NO_SUPPLY = ('no water', 'no electricity', 'no power', 'pani nahi aa', 'bijli nahi', 'पानी नहीं आ', 'बिजली नहीं',
             'पाणी येत नाही', 'वीज नाही', 'whole house', 'entire house', 'poore ghar')
URGENT_WORDS = ('urgent', 'asap', 'immediately', 'emergency', 'right now', 'quickly', 'turant', 'jaldi', 'abhi',
                'fauran', 'तुरंत', 'जल्दी', 'फौरन', 'अभी', 'लगेच', 'तातडीने', 'आत्ताच', 'लवकर')

SAFETY = {
    'electrical': {
        'en': 'Possible electrical hazard. If it is safe, switch off the main supply (MCB). Do not touch wet switches or exposed wires, and keep children away. Wait for a professional.',
        'hi': 'बिजली से खतरा हो सकता है। सुरक्षित हो तो मेन स्विच (MCB) बंद करें। गीले स्विच या खुले तार न छुएँ, बच्चों को दूर रखें और पेशेवर का इंतज़ार करें।',
        'mr': 'विजेचा धोका असू शकतो. सुरक्षित असल्यास मुख्य स्विच (MCB) बंद करा. ओले स्विच किंवा उघड्या तारांना हात लावू नका, मुलांना दूर ठेवा आणि व्यावसायिकाची वाट पाहा.',
    },
    'fire': {
        'en': 'Smoke or a burning smell can mean a fire risk. Switch off power if it is safe, move away and call 112 (or the fire service on 101) if there is any flame or heavy smoke.',
        'hi': 'धुआँ या जलने की गंध आग का खतरा हो सकता है। सुरक्षित हो तो बिजली बंद करें, दूर हटें और आग या घना धुआँ हो तो 112 (या दमकल 101) पर कॉल करें।',
        'mr': 'धूर किंवा जळण्याचा वास आगीचा धोका दर्शवू शकतो. सुरक्षित असल्यास वीज बंद करा, दूर जा आणि ज्वाला किंवा दाट धूर असल्यास 112 (किंवा अग्निशमन 101) वर कॉल करा.',
    },
    'gas': {
        'en': 'Suspected gas leak: close the regulator or valve, open windows, do not use switches, flames or phones near the leak, leave the area and call the LPG emergency line 1906.',
        'hi': 'गैस लीक की आशंका: रेगुलेटर बंद करें, खिड़कियाँ खोलें, पास में स्विच, आग या फ़ोन का उपयोग न करें, जगह छोड़ें और LPG आपात नंबर 1906 पर कॉल करें।',
        'mr': 'गॅस गळतीची शंका: रेग्युलेटर बंद करा, खिडक्या उघडा, जवळ स्विच, ज्वाला किंवा फोन वापरू नका, जागा सोडा आणि LPG आपत्कालीन क्रमांक 1906 वर कॉल करा.',
    },
    'water': {
        'en': 'Heavy water flow: close the main water valve if you can. If water is near switches or sockets, switch off the electricity supply before going near it.',
        'hi': 'तेज़ पानी बह रहा है: हो सके तो मुख्य वाल्व बंद करें। अगर पानी स्विच या सॉकेट के पास है, तो पास जाने से पहले बिजली बंद करें।',
        'mr': 'जास्त पाणी वाहत आहे: शक्य असल्यास मुख्य व्हॉल्व बंद करा. पाणी स्विच किंवा सॉकेटजवळ असल्यास जवळ जाण्यापूर्वी वीज बंद करा.',
    },
}

QUESTIONS = {
    'none': {
        'en': 'We could not tell which trade fits. What needs fixing: electrical, plumbing, woodwork, painting, AC, an appliance, a vehicle or masonry?',
        'hi': 'हम समझ नहीं पाए कि कौन-सी सेवा चाहिए। क्या ठीक कराना है: बिजली, प्लंबिंग, लकड़ी, पेंट, एसी, उपकरण, वाहन या चिनाई?',
        'mr': 'कोणती सेवा लागेल ते समजले नाही. काय दुरुस्त करायचे आहे: वीज, नळकाम, सुतारकाम, रंगकाम, एसी, उपकरण, वाहन की गवंडीकाम?',
    },
    'motor': {
        'en': 'Is the motor humming or burnt (electrical), or running without lifting water (plumbing)?',
        'hi': 'क्या मोटर सिर्फ़ गुनगुना रही है या जल गई है (बिजली का काम), या चल रही है पर पानी नहीं चढ़ा रही (प्लंबिंग)?',
        'mr': 'मोटर फक्त गुणगुणते किंवा जळली आहे (विजेचे काम), की चालते पण पाणी वर चढवत नाही (नळकाम)?',
    },
    'pair': {
        'en': 'Is this mainly {a} or {b}? Pick the closer one so we match the right professional.',
        'hi': 'यह मुख्य रूप से {a} है या {b}? सही पेशेवर के लिए नज़दीकी विकल्प चुनें।',
        'mr': 'हे मुख्यतः {a} आहे की {b}? योग्य व्यावसायिकासाठी जवळचा पर्याय निवडा.',
    },
}

DEVANAGARI = re.compile(r'[ऀ-ॿ]')
TOKEN = re.compile(r'[\wऀ-ॿ.]+', re.UNICODE)
MARATHI_MARKERS = ('आहे', 'नाही', 'माझ्या', 'माझा', 'माझी', 'माझे', 'झाला', 'झाली', 'करत', 'होत', 'येत', 'मध्ये',
                   'ला', 'चा', 'ची', 'चे', 'तून', 'आमच्या', 'खूप', 'गळत', 'लागत')
HINDI_MARKERS = ('है', 'हैं', 'नहीं', 'मेरा', 'मेरे', 'मेरी', 'रहा', 'रही', 'हो', 'का', 'की', 'के', 'में', 'से',
                 'हमारे', 'बहुत')
HINGLISH_MARKERS = ('hai', 'nahi', 'nahin', 'raha', 'rahi', 'mera', 'meri', 'mere', 'ho', 'ke', 'ka', 'ki', 'se',
                    'mein', 'niche', 'paani', 'pani', 'bahut', 'kar', 'gaya', 'gayi', 'chal', 'kya', 'ghar')


def normalize(text: str) -> str:
    text = unicodedata.normalize('NFC', text).lower()
    text = text.replace('‍', '').replace('‌', '')
    text = re.sub(r'[^\wऀ-ॿ.\s-]', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def detect_language(norm: str, tokens: list[str]) -> str:
    if DEVANAGARI.search(norm):
        mr = sum(tok in MARATHI_MARKERS or tok.endswith(('ाचा', 'ाची', 'ाचे', 'ातून', 'ामध्ये')) for tok in tokens)
        hi = sum(tok in HINDI_MARKERS for tok in tokens)
        return 'mr' if mr > hi else 'hi'
    hinglish = sum(tok in HINGLISH_MARKERS for tok in tokens)
    return 'hinglish' if hinglish >= 2 else 'en'


def ui_language(language: str) -> str:
    return 'hi' if language in ('hi', 'hinglish') else 'mr' if language == 'mr' else 'en'


def term_matches(term: Term, norm: str, tokens: list[str]) -> bool:
    if ' ' in term.text:
        return term.text in norm
    if term.exact:
        return term.text in tokens
    return any(tok.startswith(term.text) for tok in tokens)


def contains(norm: str, tokens: list[str], needles: tuple[str, ...]) -> list[str]:
    found = []
    for needle in needles:
        hit = needle in norm if (' ' in needle or DEVANAGARI.search(needle)) else any(tok.startswith(needle) for tok in tokens)
        if hit:
            found.append(needle)
    return found


def classify(text: str) -> dict:
    started = time.perf_counter()
    norm = normalize(text)
    tokens = TOKEN.findall(norm)
    language = detect_language(norm, tokens)
    lang = ui_language(language)

    scores: dict[str, float] = dict.fromkeys(TRADES, 0.0)
    skills: dict[str, dict[str, float]] = {trade: {} for trade in TRADES}
    objects: list[str] = []
    for trade, terms in LEXICON.items():
        for term in terms:
            if term_matches(term, norm, tokens):
                scores[trade] += term.weight
                if term.skill:
                    skills[trade][term.skill] = skills[trade].get(term.skill, 0) + term.weight
                if term.weight >= 2.5 and term.text not in objects:
                    objects.append(term.text)

    # A fridge, freezer or washing machine that is "not cooling" or "leaking" is an appliance job.
    if scores['appliance-technician'] >= 3 and scores['ac-technician'] and not term_matches(t('ac', 0, exact=True), norm, tokens):
        scores['ac-technician'] *= 0.3
    strong_plumbing = any(term.weight >= 2.5 and term_matches(term, norm, tokens) for term in LEXICON['plumber'])
    if scores['ac-technician'] >= 3 and scores['plumber'] and not strong_plumbing:
        scores['plumber'] *= 0.4  # water dripping from an AC unit is an AC job

    # An appliance (geyser, RO, washing machine) that leaks is an appliance job, not plumbing.
    if scores['appliance-technician'] >= 3 and scores['plumber'] and not strong_plumbing:
        scores['plumber'] *= 0.4

    pump_hits = [w for w in PUMP_TOKENS if w in tokens] + [p for p in PUMP_PHRASES if p in norm]
    explained = any(scores[tr] >= 2.5 for tr in ('carpenter', 'painter', 'ac-technician', 'appliance-technician', 'mechanic'))
    explained = explained or any(term.text in ELECTRIC_OBJECTS and term_matches(term, norm, tokens) for term in LEXICON['electrician'])
    pump_rule = bool(pump_hits) and not explained
    if pump_rule:
        scores['plumber'] += 3.5
        scores['electrician'] = max(scores['electrician'], 0.55 * scores['plumber'])
        if scores['electrician'] >= scores['plumber']:
            scores['plumber'] = scores['electrician'] + 0.5
        for trade, skill in PUMP_SKILLS.items():
            skills[trade][skill] = skills[trade].get(skill, 0) + 1
        for word in pump_hits:
            if word not in objects:
                objects.append(word)

    ranked = sorted(TRADES, key=lambda trade: scores[trade], reverse=True)
    top, second = ranked[0], ranked[1]
    s1, s2 = scores[top], scores[second]
    symptoms = [label for label, needles in SYMPTOMS if contains(norm, tokens, needles)]
    hazards = [label for label, needles in HAZARDS if contains(norm, tokens, needles)]
    urgent_words = contains(norm, tokens, URGENT_WORDS)

    if hazards:
        urgency = 'emergency'
        urgency_reasons = [f'{h} hazard mentioned' for h in hazards]
    elif urgent_words:
        urgency = 'high'
        urgency_reasons = ['customer asked for urgent help']
    elif contains(norm, tokens, NO_SUPPLY):
        urgency = 'high'
        urgency_reasons = ['essential supply affected']
    else:
        urgency = 'normal'
        urgency_reasons = []

    clarifying: str | None = None
    if s1 == 0:
        trade = None
        confidence = 0.0
        clarifying = QUESTIONS['none'][lang]
        alternatives: list[str] = []
        skill_list: list[str] = []
    else:
        trade = top
        margin = (s1 - s2) / s1
        confidence = round(min(0.95, 0.3 + 0.12 * min(s1, 4) + 0.3 * margin), 2)
        alternatives = [other for other in ranked[1:3] if scores[other] >= max(1.5, 0.45 * s1)]
        if pump_rule:
            if 'electrician' not in alternatives:
                alternatives = ['electrician', *alternatives][:2]
            clarifying = QUESTIONS['motor'][lang]
        elif alternatives and margin < 0.3:
            idx = {'en': 0, 'hi': 1, 'mr': 2}[lang]
            clarifying = QUESTIONS['pair'][lang].format(a=TRADE_NAMES[top][idx], b=TRADE_NAMES[alternatives[0]][idx])
        ordered = sorted(skills[top].items(), key=lambda item: item[1], reverse=True)
        skill_list = [slug for slug, _ in ordered] or [DEFAULT_SKILL[top]]

    reasons = []
    if trade:
        reasons.append('Matched words: ' + ', '.join(objects[:5]) if objects else 'Matched trade vocabulary')
        if alternatives:
            reasons.append('Also similar to: ' + ', '.join(alternatives))
    safety = [SAFETY[h][lang] for h in hazards]
    # Never a dead end: always three trades to pick from, best guesses first.
    suggestions = ([trade] if trade else []) + [a for a in alternatives]
    suggestions += [tr for tr in ranked if scores[tr] > 0 and tr not in suggestions]
    suggestions += [tr for tr in POPULAR if tr not in suggestions]

    # Optional second stage: only when the lexicon could not decide, and only if configured.
    method = METHOD
    if llm.configured() and (trade is None or confidence < LLM_CONFIDENCE):
        answer = llm.suggest(text, SKILLS_BY_TRADE)
        if answer and answer.trade and (trade is None or answer.trade in suggestions):
            previous = [tr for tr in [trade, *alternatives] if tr and tr != answer.trade]
            trade = answer.trade
            alternatives = previous[:2]
            skill_list = answer.skills or [DEFAULT_SKILL[trade]]
            confidence = max(confidence, LLM_CONFIDENCE)
            if not pump_rule:
                clarifying = None
            reasons = [*reasons, 'A local language model chose this trade when the word list could not decide.']
            suggestions = [trade, *[tr for tr in suggestions if tr != trade]]
            method = ('lexicon+ollama:' + llm.model_name())[:60]
    return {
        'trade': trade,
        'alternatives': alternatives,
        'suggestions': suggestions[:3],
        'skills': skill_list,
        'symptoms': symptoms,
        'objects': objects[:6],
        'urgency': urgency,
        'urgencyReasons': urgency_reasons,
        'hazards': hazards,
        'safety': safety,
        'language': language,
        'confidence': confidence,
        'confidenceKind': 'heuristic',
        'clarifyingQuestion': clarifying,
        'reasons': reasons,
        'scores': {k: round(v, 2) for k, v in scores.items() if v},
        'method': method,
        'modelVersion': MODEL_VERSION,
        'advisory': True,
        'latencyMs': round((time.perf_counter() - started) * 1000, 2),
    }
