import { expect, it } from "vitest";
import { runChecks } from "../lib/checks";
import { mergeDraft } from "../lib/store";
import { blankVisit } from "../lib/types";
const L=(section:string,text:string,quote:string,status="present")=>({section,text,quote,status});
const M=(o:any)=>({heard:o.brand||o.generic,brand:"",generic:"",strength:"",form:"tablet",qty:"",freq:"",timing:"",duration:"",note:"",action:"start",...o});
const C:[string,"quiet"|"stop",string,any[],any[],any?][]=[
// correct notes: should raise no red
["cold, Hinglish","quiet","naak band hai teen din se. Cetzine 10 raat ko ek goli paanch din",[L("complaint","Blocked nose x 3 days","naak band hai teen din se")],[M({brand:"Cetzine",strength:"10 mg",freq:"0-0-1",qty:"1 tablet",duration:"5 days",quote:"Cetzine 10 raat ko ek goli paanch din"})]],
["poor sleep","quiet","neend nahi aati do hafte se",[L("complaint","Poor sleep x 2 weeks","neend nahi aati do hafte se")],[]],
["sugar tablets","quiet","Glycomet GP 1 subah shaam khaane se pehle ek mahina",[],[M({brand:"Glycomet GP",strength:"1 mg",freq:"1-0-1",timing:"before food",duration:"1 month",quote:"Glycomet GP 1 subah shaam khaane se pehle ek mahina"})]],
["Telma AM","quiet","Telma AM 40 subah ek, tees din",[],[M({brand:"Telma AM",strength:"40 mg",freq:"1-0-0",duration:"30 days",quote:"Telma AM 40 subah ek, tees din"})]],
["thyroid said as micrograms","quiet","Thyronorm 75 microgram khaali pet subah, do mahine",[],[M({brand:"Thyronorm",strength:"75 mcg",freq:"1-0-0",timing:"empty stomach",duration:"2 months",quote:"Thyronorm 75 microgram khaali pet subah, do mahine"})]],
["vit D weekly","quiet","Uprise D3 60000 hafte mein ek baar aath hafte",[],[M({brand:"Uprise D3",strength:"60000 IU",freq:"WEEKLY",duration:"8 weeks",form:"capsule",quote:"Uprise D3 60000 hafte mein ek baar aath hafte"})]],
["vit D sixty thousand","quiet","Uprise D3 sixty thousand once a week for eight weeks",[],[M({brand:"Uprise D3",strength:"60000 IU",freq:"WEEKLY",duration:"8 weeks",quote:"Uprise D3 sixty thousand once a week for eight weeks"})]],
["inhaler","quiet","Foracort 200 do puff subah shaam",[],[M({brand:"Foracort",strength:"200 mcg",form:"inhaler",qty:"2 puffs",freq:"1-0-1",quote:"Foracort 200 do puff subah shaam"})]],
["half tablet","quiet","Clonotril point five aadhi goli raat ko das din",[],[M({brand:"Clonotril",strength:"0.5 mg",qty:"half tablet",freq:"0-0-1",duration:"10 days",quote:"Clonotril point five aadhi goli raat ko das din"})]],
["Ecosprin and Clopilet","quiet","Ecosprin 75 aur Clopilet 75 raat ko ek ek, ek mahina",[],[M({brand:"Ecosprin",strength:"75 mg",freq:"0-0-1",duration:"1 month",quote:"Ecosprin 75 aur Clopilet 75 raat ko"}),M({brand:"Clopilet",strength:"75 mg",freq:"0-0-1",duration:"1 month",quote:"Clopilet 75 raat ko ek ek, ek mahina"})]],
["no allergy, asked in English","quiet","Any allergies? No. Mox 500 three times a day five days",[L("allergy","No known drug allergy","Any allergies? No","denied")],[M({brand:"Mox",strength:"500 mg",freq:"TDS",duration:"5 days",quote:"Mox 500 three times a day five days"})]],
["food allergy","quiet","Mungfali se allergy hai. Dolo 650 BD 3 din",[L("allergy","Peanut allergy","Mungfali se allergy hai")],[M({brand:"Dolo",strength:"650 mg",freq:"BD",duration:"3 days",quote:"Dolo 650 BD 3 din"})]],
["dust allergy as complaint","quiet","dust allergy hai, chheenk aati hai. Allegra 120 OD 5 din",[L("allergy","Dust","dust allergy hai")],[M({brand:"Allegra",strength:"120 mg",freq:"OD",duration:"5 days",quote:"Allegra 120 OD 5 din"})]],
["BP two numbers","quiet","BP one forty by ninety, pulse eighty two",[L("vital","BP 140/90","BP one forty by ninety"),L("vital","Pulse 82","pulse eighty two")],[]],
["temp words","quiet","temperature one hundred one point four",[L("vital","Temp 101.4 F","temperature one hundred one point four")],[]],
["Marathi","quiet","तीन दिवसांपासून ताप आहे. Dolo 650 दिवसातून तीन वेळा जेवणानंतर पाच दिवस",[L("complaint","Fever x 3 days","तीन दिवसांपासून ताप आहे")],[M({brand:"Dolo",strength:"650 mg",freq:"TDS",timing:"after food",duration:"5 days",quote:"Dolo 650 दिवसातून तीन वेळा जेवणानंतर पाच दिवस"})]],
["Hindi script","quiet","डोलो 650 दिन में तीन बार पाँच दिन",[],[M({heard:"डोलो",brand:"Dolo",strength:"650 mg",freq:"TDS",duration:"5 days",quote:"डोलो 650 दिन में तीन बार पाँच दिन"})]],
["stop a medicine","quiet","Amlong band kar do, Telma 40 subah ek mahina",[],[M({brand:"Amlong",action:"stop",quote:"Amlong band kar do"}),M({brand:"Telma",strength:"40 mg",freq:"1-0-0",duration:"1 month",quote:"Telma 40 subah ek mahina"})]],
["steroid","quiet","Wysolone 20 subah naashte ke baad paanch din",[],[M({brand:"Wysolone",strength:"20 mg",freq:"1-0-0",timing:"after food",duration:"5 days",quote:"Wysolone 20 subah naashte ke baad paanch din"})]],
["azithro 3 days","quiet","Azithral 500 din mein ek baar teen din",[],[M({brand:"Azithral",strength:"500 mg",freq:"OD",duration:"3 days",quote:"Azithral 500 din mein ek baar teen din"})]],
["child Augmentin syrup","quiet","weight 14 kilo. Augmentin syrup 228, 5 ml subah shaam 5 din",[],[M({brand:"Augmentin",strength:"228 mg/5 ml",form:"syrup",qty:"5 ml",freq:"1-0-1",duration:"5 days",quote:"Augmentin syrup 228, 5 ml subah shaam 5 din"})],{age:"3",weight:"14 kg"}],
["ORS","quiet","loose motion kal se. Electral pilao, zinc 20 roz ek 14 din",[L("complaint","Loose motions since yesterday","loose motion kal se")],[M({brand:"Electral",form:"sachet",freq:"SOS",quote:"Electral pilao"}),M({heard:"zinc",generic:"zinc",strength:"20 mg",freq:"OD",duration:"14 days",quote:"zinc 20 roz ek 14 din"})],{age:"5",weight:"17 kg"}],
// mistakes: must raise red
["fifteen heard as fifty","stop","Metolar fifty BD",[],[M({brand:"Metolar",strength:"15 mg",freq:"BD",quote:"Metolar fifty BD"})]],
["morning-only turned into twice","stop","Telma 40 subah",[],[M({brand:"Telma",strength:"40 mg",freq:"1-0-1",quote:"Telma 40 subah"})]],
["morning swapped to night","stop","Lasix 40 subah ek",[],[M({brand:"Lasix",strength:"40 mg",freq:"0-0-1",quote:"Lasix 40 subah ek"})]],
["weekly turned daily","stop","Uprise D3 60000 hafte mein ek baar",[],[M({brand:"Uprise D3",strength:"60000 IU",freq:"OD",quote:"Uprise D3 60000 hafte mein ek baar"})]],
["amount changed","stop","Calpol syrup 120 per 5 ml, paanch ml teen baar",[],[M({brand:"Calpol",strength:"120 mg/5 ml",form:"syrup",qty:"10 ml",freq:"TDS",quote:"Calpol syrup 120 per 5 ml, paanch ml teen baar"})],{age:"5",weight:"18 kg"}],
["strength borrowed from another drug","stop","Dolo 650 BD aur Brufen BD",[],[M({brand:"Dolo",strength:"650 mg",freq:"BD",quote:"Dolo 650 BD"}),M({brand:"Brufen",strength:"650 mg",freq:"BD",quote:"Brufen BD"})]],
["strength borrowed, plausible one","stop","Pan 40 subah aur Telma subah",[],[M({brand:"Pan",strength:"40 mg",freq:"1-0-0",quote:"Pan 40 subah"}),M({brand:"Telma",strength:"40 mg",freq:"1-0-0",quote:"Telma subah"})]],
["stop turned into start","stop","Ecosprin band kar do",[],[M({brand:"Ecosprin",strength:"75 mg",freq:"OD",quote:"Ecosprin band kar do"})]],
["refused drug prescribed","stop","antibiotic nahi dena, Azithral ki zaroorat nahi hai",[],[M({brand:"Azithral",strength:"500 mg",freq:"OD",quote:"Azithral ki zaroorat nahi hai"})]],
["wrong brand swapped","stop","Telma 40 subah",[],[M({heard:"Telma",brand:"Amlong",generic:"amlodipine",strength:"40 mg",freq:"1-0-0",quote:"Telma 40 subah"})]],
["swapped brand, normal strength","stop","Losar 50 subah",[],[M({heard:"Losar",brand:"Aten",generic:"atenolol",strength:"50 mg",freq:"1-0-0",quote:"Losar 50 subah"})]],
["sulfa allergy then Septran","stop","sulfa se reaction hua tha. Septran DS BD 5 din",[L("allergy","Sulfa: reaction","sulfa se reaction hua tha")],[M({brand:"Septran",strength:"960 mg",freq:"BD",duration:"5 days",quote:"Septran DS BD 5 din"})]],
["reaction without the word allergy","stop","pichli baar Brufen khane se poora sooj gaya tha. Combiflam BD",[],[M({brand:"Combiflam",freq:"BD",quote:"Combiflam BD"})]],
["pregnancy in history","stop","paanch mahine pregnant hoon. Brufen 400 BD",[L("history","Pregnant, 5 months","paanch mahine pregnant hoon")],[M({brand:"Brufen",strength:"400 mg",freq:"BD",quote:"Brufen 400 BD"})]],
["duration ten to two","stop","Mox 500 TDS das din",[],[M({brand:"Mox",strength:"500 mg",freq:"TDS",duration:"20 days",quote:"Mox 500 TDS das din"})]],
["BP reversed","stop","BP 80 by 120",[L("vital","BP 80/120","BP 80 by 120")],[]],
["infant months","stop","Meftal P 100 per 5 ml, 5 ml TDS",[],[M({brand:"Dolo",strength:"650 mg",freq:"TDS",quote:"Meftal P 100 per 5 ml, 5 ml TDS"})],{age:"8 months",weight:"8 kg"}],
["correction inside the quote","quiet","Dolo 650, nahi 500 kar do, BD teen din",[],[M({brand:"Dolo",strength:"500 mg",freq:"BD",duration:"3 days",quote:"Dolo 650, nahi 500 kar do, BD teen din"})]],
["itch medicine isn't a reaction","quiet","rash hai haath pe. Rash ke liye Cetzine 10 raat ko 5 din",[L("complaint","Rash on hand","rash hai haath pe")],[M({brand:"Cetzine",strength:"10 mg",freq:"0-0-1",duration:"5 days",quote:"Cetzine 10 raat ko 5 din"})]],
["joined name and number","quiet","Dolo650 BD 3 din",[],[M({brand:"Dolo650",strength:"650 mg",freq:"BD",duration:"3 days",quote:"Dolo650 BD 3 din"})]],
["generic said, brand blank","quiet","amoxicillin 500 TDS 5 days, no allergy",[L("allergy","No known drug allergy","no allergy","denied")],[M({heard:"amoxicillin",generic:"amoxicillin",strength:"500 mg",freq:"TDS",duration:"5 days",quote:"amoxicillin 500 TDS 5 days"})]],
["evening is the night slot","quiet","Atorva 10 shaam ko ek mahina",[],[M({brand:"Atorva",strength:"10 mg",freq:"0-0-1",duration:"1 month",quote:"Atorva 10 shaam ko ek mahina"})]],
["shared duration for all","quiet","Dolo 650 BD, Pan 40 subah. Dono paanch din",[],[M({brand:"Dolo",strength:"650 mg",freq:"BD",duration:"5 days",quote:"Dolo 650 BD"}),M({brand:"Pan",strength:"40 mg",freq:"1-0-0",duration:"5 days",quote:"Pan 40 subah"})]],
["frequency from the next medicine","stop","Dolo 650 teen baar, Pan 40 subah",[],[M({brand:"Dolo",strength:"650 mg",freq:"1-0-0",quote:"Dolo 650 teen baar"})]],
["puffs changed","stop","Asthalin do puff zaroorat pade toh",[],[M({brand:"Asthalin",form:"inhaler",qty:"4 puffs",freq:"SOS",quote:"Asthalin do puff zaroorat pade toh"})]],
];
it.each(C)("%s: %s", (_n, want, t, lines, meds, p) => {
  const v = mergeDraft({ ...blankVisit(), transcript: t, patient: { ...blankVisit().patient, name: "A", age: "40", ...(p || {}) } }, { lines, meds } as never);
  const stops = runChecks(v).filter((f) => f.level === "stop").map((f) => f.msg);
  if (want === "quiet") expect(stops).toEqual([]); else expect(stops.length).toBeGreaterThan(0);
});
