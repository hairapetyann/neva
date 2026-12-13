// Public menu snapshots, checked 2026-12-13. No account IDs or bookable inventory.
// Text triples: Russian, Armenian, English. Rows: category, AMD, minutes, labels.
type Triple=[string,string,string];
type Listing={name:string,phone:string,source:string,booking?:string,address:Triple,menu:[number,number,number,...Triple][]};
const listings:Listing[]=[
 {name:"ARI beauty space",phone:"+37444123111",source:"https://emly.am/b/arievn?lng=en_US",booking:"https://emly.am/b/arievn/booking",
  address:["Ерванда Кочара, 20", "Երվանդ Քոչարի 20", "20 Yervand Kochar St"],menu:[
  [0, 6000, 90, "Женская стрижка · стилист", "Կանացի սանրվածք · ոճաբան", "Women's haircut · stylist"],
  [0, 10000, 90, "Женская стрижка · арт-стилист", "Կանացի սանրվածք · ավագ ոճաբան", "Women's haircut · art stylist"],
  [0, 15000, 120, "Сухая стрижка кудрей", "Գանգուր մազերի չոր կտրվածք", "Dry curly haircut"],
  [0, 3000, 30, "Укладка феном · стилист", "Հարդարում ֆենով · ոճաբան", "Blow-dry · stylist"],
  [0, 2000, 30, "Стрижка чёлки · стилист", "Խոպոպների կտրվածք · ոճաբան", "Fringe trim · stylist"],
  [0, 15000, 120, "Окрашивание корней · стилист", "Արմատների ներկում · ոճաբան", "Root colour · stylist"],
 ]},
 {name:"Maravilla Beauty House",phone:"+37410533823",source:"https://emly.am/b/maravilla?lng=en_US",booking:"https://emly.am/b/maravilla/booking",
  address:["Теряна, 3А", "Տերյան 3Ա", "3A Teryan St"],menu:[
  [1, 5000, 60, "Классический маникюр", "Դասական մատնահարդարում", "Classic manicure"],
  [2, 8000, 30, "Массаж лица", "Դեմքի մերսում", "Facial massage"],
  [2, 15000, 40, "Уход за лицом Holy Land", "Դեմքի խնամք Holy Land", "Holy Land facial"],
  [0, 7000, 45, "Женская стрижка", "Կանացի սանրվածք", "Women's haircut"],
  [0, 5000, 30, "Детская стрижка", "Մանկական սանրվածք", "Children's haircut"],
  [1, 13000, 90, "Классический педикюр", "Դասական ոտնահարդարում", "Classic pedicure"],
 ]},
 {name:"hos.beauty",phone:"+37455045015",source:"https://emly.am/b/hosbeauty?lng=en_US",booking:"https://emly.am/b/hosbeauty/booking?location=5c18af7a40d3ed0004177ec4",
  address:["Папа Тагавора, 4/4", "Պապ Թագավորի 4/4", "4/4 Pap Tagavor St"],menu:[
  [1, 9000, 90, "Маникюр с гелем", "Մատնահարդարում և գել", "Gel manicure"],
  [1, 10000, 60, "Японский маникюр Masura", "Ճապոնական մատնահարդարում Masura", "Masura Japanese manicure"],
  [1, 15000, 75, "Японский педикюр", "Ճապոնական ոտնահարդարում", "Japanese pedicure"],
  [0, 8000, 60, "Стрижка", "Սանրվածք", "Haircut"],
  [0, 6000, 60, "Укладка феном", "Հարդարում ֆենով", "Blow-dry"],
  [4, 19900, 120, "Ламинирование бровей и ресниц", "Հոնքերի և թարթիչների լամինացիա", "Brow and lash lamination"],
 ]},
 {name:"Amore Beauty",phone:"+37443811001",source:"https://emly.am/b/amorebeauty?lng=en_US",booking:"https://emly.am/b/amorebeauty/booking",
  address:["Ленинградян, 23/7", "Լենինգրադյան 23/7", "23/7 Leningradyan St"],menu:[
  [0, 3000, 50, "Стрижка", "Սանրվածք", "Haircut"],
  [0, 3000, 40, "Прямая укладка феном", "Ուղիղ հարդարում ֆենով", "Straight blow-dry"],
  [4, 3000, 15, "Коррекция бровей", "Հոնքերի ձևավորում", "Brow shaping"],
  [4, 5000, 30, "Коррекция и окрашивание бровей", "Հոնքերի ձևավորում և ներկում", "Brow shaping and tinting"],
  [1, 4000, 30, "Маникюр", "Մատնահարդարում", "Manicure"],
  [1, 5000, 40, "Маникюр с лаком", "Մատնահարդարում և լաք", "Manicure with polish"],
 ]},
 {name:"Simpatica Studios",phone:"+37495506507",source:"https://emly.am/b/simpatica/",booking:"https://emly.am/b/simpatica/booking?location=654e00c1d1caad6c1330675a",
  address:["Манандяна, 33/3", "Մանանդյան 33/3", "33/3 Manandyan St"],menu:[
  [1, 3000, 30, "Маникюр", "Մատնահարդարում", "Manicure"],
  [1, 7000, 80, "Маникюр с гель-лаком", "Մատնահարդարում և գելլաք", "Gel polish manicure"],
  [1, 8000, 60, "Маникюр с гелем", "Մատնահարդարում և գել", "Gel manicure"],
  [1, 4000, 40, "Снятие покрытия и маникюр", "Ծածկույթի հեռացում և մատնահարդարում", "Polish removal and manicure"],
  [1, 2000, 20, "Снятие покрытия", "Ծածկույթի հեռացում", "Polish removal"],
  [1, 12000, 60, "Полный смарт-педикюр", "Ամբողջական սմարթ ոտնահարդարում", "Full smart pedicure"],
 ]},
 {name:"Trendi Salon and bijoux",phone:"+37495100990",source:"https://emly.am/b/trendi",booking:"https://emly.am/b/trendi/booking",
  address:["Сарьяна, 24Б", "Սարյան 24Բ", "24B Saryan St"],menu:[
  [0, 4000, 90, "Стрижка", "Սանրվածք", "Haircut"],
  [0, 3000, 90, "Укладка волос", "Մազերի հարդարում", "Hair styling"],
  [0, 20000, 240, "Кератиновое выпрямление", "Կերատինային հարթեցում", "Keratin straightening"],
  [0, 5000, 60, "Восстановление волос", "Մազերի վերականգնում", "Hair repair"],
  [0, 6000, 90, "Окрашивание в один тон с краской", "Միատոն ներկում՝ ներկը ներառյալ", "Single colour including dye"],
  [1, 8000, 60, "Японский педикюр", "Ճապոնական ոտնահարդարում", "Japanese pedicure"],
 ]},
 {name:"Express Chic",phone:"+37495760067",source:"https://emly.am/b/expresschic?lng=en_US",booking:"https://emly.am/b/expresschic/booking",
  address:["Газара Парпеци, 9А", "Ղազար Փարպեցու 9Ա", "9A Ghazar Parpetsi St"],menu:[
  [0, 5000, 45, "Женская стрижка", "Կանացի սանրվածք", "Women's haircut"],
  [0, 6000, 60, "Мужская стрижка", "Տղամարդու սանրվածք", "Men's haircut"],
  [0, 4000, 45, "Экспресс-укладка коротких волос", "Կարճ մազերի էքսպրես հարդարում", "Short hair express blow-dry"],
  [0, 5000, 45, "Экспресс-укладка средних волос", "Միջին մազերի էքսպրես հարդարում", "Medium hair express blow-dry"],
  [0, 6000, 60, "Экспресс-укладка длинных волос", "Երկար մազերի էքսպրես հարդարում", "Long hair express blow-dry"],
  [0, 8000, 50, "Экспресс-стрижка с укладкой", "Էքսպրես կտրվածք և հարդարում", "Express haircut and blow-dry"],
 ]},
 {name:"Srap Shirinyan Beauty Lounge",phone:"+37493640002",source:"https://emly.am/b/srapbeautylounge?lng=en_US",booking:"https://emly.am/b/srapbeautylounge/booking",
  address:["Сарьяна, 40", "Սարյան 40", "40 Saryan St"],menu:[
  [0, 7000, 40, "Стрижка", "Սանրվածք", "Haircut"],
  [0, 4000, 40, "Укладка прямых волос 30–60 см", "Ուղիղ հարդարում 30–60 սմ", "Straight brushing 30–60 cm"],
  [0, 20000, 120, "Свадебная причёска", "Հարսանեկան սանրվածք", "Bridal hairstyle"],
  [0, 20000, 120, "Вечерняя причёска", "Երեկոյան սանրվածք", "Evening hairstyle"],
  [4, 3000, 30, "Коррекция бровей", "Հոնքերի ձևավորում", "Brow shaping"],
  [4, 2000, 40, "Окрашивание бровей", "Հոնքերի ներկում", "Brow tint"],
 ]},
 {name:"Aura Wellness",phone:"+37498897575",source:"https://emly.am/b/aurawellness?lng=en_US",booking:"https://emly.am/b/aurawellness/booking",
  address:["Пушкина, 21/3", "Պուշկինի 21/3", "21/3 Pushkin St"],menu:[
  [2, 17000, 45, "Скульптурный массаж лица", "Դեմքի քանդակային մերսում", "Sculpting facial massage"],
  [2, 20000, 90, "Ультразвуковая чистка лица", "Դեմքի ուլտրաձայնային մաքրում", "Ultrasonic facial cleansing"],
  [3, 6500, 15, "Массаж рук", "Ձեռքերի մերսում", "Hand massage"],
  [3, 12000, 30, "Массаж рук", "Ձեռքերի մերսում", "Hand massage"],
  [3, 42000, 120, "Расслабляющий массаж", "Հանգստացնող մերսում", "Relaxation massage"],
  [3, 15000, 30, "Массаж стоп горячими и холодными камнями", "Ոտնաթաթերի մերսում տաք և սառը քարերով", "Hot and cold stone foot massage"],
 ]},
 {name:"Thai Home",phone:"+37499522599",source:"https://emly.am/b/5c49a7da7b44f30004a3c54e?lng=ru_RU&location=5da6eb5e6018a70004e75360",
  address:["Туманяна, 24", "Թումանյան 24", "24 Tumanyan St"],menu:[
  [3, 10000, 60, "Традиционный тайский массаж", "Ավանդական թայլանդական մերսում", "Traditional Thai massage"],
  [3, 12000, 60, "Тайский массаж с маслом", "Թայլանդական յուղային մերսում", "Thai oil massage"],
  [3, 13000, 60, "Аромамассаж «Нирвана»", "Արոմամերսում «Նիրվանա»", "Nirvana aroma massage"],
  [3, 14000, 60, "Массаж горячими камнями", "Տաք քարերով մերսում", "Hot stone massage"],
  [3, 14000, 60, "Шоколадный массаж", "Շոկոլադե մերսում", "Chocolate massage"],
  [3, 15000, 60, "Массаж с аромасвечой", "Մերսում բուրավետ մոմով", "Aroma candle massage"],
 ]}
];
export function yerevan(cookie='',native:{name?:unknown,address?:unknown}[]=[]){
 const lang=cookie.match(/(?:^|; *)neva_lang=(en|hy)(?:;|$)/)?.[1];
 const i=lang==='hy'?1:lang==='en'?2:0;
 const norm=(s:unknown)=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 return listings.flatMap((s,n)=>{
  if(native.some(row=>norm(row.name)===norm(s.name)&&s.address.some(addr=>norm(addr)===norm(row.address))))return [];
  return [{id:'evn-'+n,name:s.name,address:s.address[i],phone:s.phone,source:s.source,booking:s.booking,checked:'2026-12-13',
   services:s.menu.map(([kind,price,minutes,...labels])=>({kind,price,minutes,service:labels[i],search:[...labels,...s.address].join(' ').toLowerCase()}))}];
 });
}
