import type { Lang } from '@/state/stores'

/** Thai names of known bodies and preset objects. Names typed by the user are shown as they are. */
const TH: Record<string, string> = {
  Sun: 'ดวงอาทิตย์', Mercury: 'ดาวพุธ', Venus: 'ดาวศุกร์', Earth: 'โลก', Moon: 'ดวงจันทร์', Mars: 'ดาวอังคาร', Phobos: 'โฟบอส', Deimos: 'ไดมอส', Jupiter: 'ดาวพฤหัสบดี', Io: 'ไอโอ', Europa: 'ยูโรปา', Ganymede: 'แกนีมีด', Callisto: 'คัลลิสโต', Saturn: 'ดาวเสาร์', Mimas: 'ไมมัส', Enceladus: 'เอนเซลาดัส', Tethys: 'ทีทิส', Dione: 'ไดโอนี', Rhea: 'เรีย', Titan: 'ไททัน', Iapetus: 'ไอแอพิตัส', Uranus: 'ดาวยูเรนัส', Miranda: 'มิแรนดา', Ariel: 'แอเรียล', Umbriel: 'อัมเบรียล', Titania: 'ทิเทเนีย', Oberon: 'โอเบอรอน', Neptune: 'ดาวเนปจูน', Triton: 'ไทรทัน', Pluto: 'ดาวพลูโต', Charon: 'แครอน', Ceres: 'ซีรีส', Vesta: 'เวสตา', Haumea: 'เฮาเมอา', Makemake: 'มาคีมาคี', Eris: 'อีริส', Halley: 'ดาวหางฮัลเลย์',
  Protostar: 'ดาวฤกษ์ก่อนเกิด', 'Red dwarf': 'ดาวแคระแดง', 'Orange dwarf': 'ดาวแคระส้ม', 'Main sequence star': 'ดาวฤกษ์แถบลำดับหลัก', 'Red giant': 'ดาวยักษ์แดง', 'Blue giant': 'ดาวยักษ์น้ำเงิน', 'Red supergiant': 'ดาวยักษ์ใหญ่แดง', 'White dwarf': 'ดาวแคระขาว', 'Proxima Centauri': 'พร็อกซิมาคนครึ่งม้า', 'Sirius A': 'ซิริอุส A', 'Sirius B': 'ซิริอุส B', Vega: 'เวกา', Rigel: 'ไรเจล', Betelgeuse: 'บีเทลจุส',
  'Terrestrial planet': 'ดาวเคราะห์หิน', 'Habitable planet': 'ดาวเคราะห์เอื้อต่อชีวิต', 'Ocean planet': 'ดาวเคราะห์มหาสมุทร', 'Desert planet': 'ดาวเคราะห์ทะเลทราย', 'Frozen planet': 'ดาวเคราะห์น้ำแข็ง', 'Lava planet': 'ดาวเคราะห์ลาวา', 'Gas giant': 'ดาวเคราะห์แก๊สยักษ์', 'Ringed giant': 'ดาวยักษ์มีวงแหวน', 'Ice giant': 'ดาวยักษ์น้ำแข็ง', 'Hot Jupiter': 'ดาวพฤหัสบดีร้อน', 'Rocky moon': 'ดวงจันทร์หิน', 'Icy moon': 'ดวงจันทร์น้ำแข็ง',
  Comet: 'ดาวหาง', Asteroid: 'ดาวเคราะห์น้อย', 'Metal asteroid': 'ดาวเคราะห์น้อยโลหะ', 'Chicxulub impactor': 'ดาวเคราะห์น้อยชิกซูลุบ', Apophis: 'อะโพฟิส', Meteor: 'สะเก็ดดาว', Meteoroid: 'สะเก็ดดาว', 'Black hole': 'หลุมดำ', 'Intermediate black hole': 'หลุมดำมวลปานกลาง', 'Supermassive black hole': 'หลุมดำมวลยิ่งยวด', 'Neutron star': 'ดาวนิวตรอน', Pulsar: 'พัลซาร์', 'Crab Pulsar': 'พัลซาร์ปู', Nebula: 'เนบิวลา', 'Planetary nebula': 'เนบิวลาดาวเคราะห์', 'Milky Way': 'ทางช้างเผือก', Andromeda: 'แอนโดรเมดา', 'Dwarf galaxy': 'ดาราจักรแคระ', 'Spiral galaxy': 'ดาราจักรกังหัน', 'Elliptical galaxy': 'ดาราจักรรี',
  'Star A': 'ดาว A', 'Star B': 'ดาว B', 'Blue companion': 'ดาวคู่สีน้ำเงิน', 'Doomed giant': 'ดาวยักษ์ใกล้ดับ', Primary: 'ดาวดวงหลัก', Secondary: 'ดาวดวงรอง', 'Sunlike star': 'ดาวคล้ายดวงอาทิตย์', 'Young star': 'ดาวอายุน้อย', 'Lost moon': 'ดวงจันทร์ที่หลงทาง', 'Proto-Earth': 'โลกยุคแรก', Theia: 'ธีอา', Rogue: 'ดาวเคราะห์พเนจร',
}
export function bodyName(name: string, lang: Lang): string {
  if (lang !== 'th') return name
  if (TH[name]) return TH[name]
  const m = /^(.+?)((?: [a-z]| \d+| remnant| nebula)+)$/.exec(name)
  return m ? bodyName(m[1], lang) + m[2].replace(' remnant', ' (ซาก)').replace(' nebula', ' (เนบิวลา)') : name
}
/** Finds text in a name in either language. */
export const nameMatches = (name: string, q: string) => { const s = q.trim().toLowerCase(); return !s || name.toLowerCase().includes(s) || bodyName(name, 'th').includes(s) }
