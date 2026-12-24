import { useMenus } from '../layout/TopBar'
import { useT } from '@/localization'
import { Dialog, Section } from '../ui'

const MOUSE = [['drag', 'drag'], ['wheel', 'wheel'], ['right', 'right'], ['click', 'click'], ['double', 'double'], ['rclick', 'menu']], TOUCH = [['one', 'drag'], ['two', 'zoompan'], ['tap', 'click'], ['dtap', 'double'], ['hold', 'menu']]
export function Help({ close }: { close: () => void }) {
  const { t } = useT(), menus = useMenus(), Rows = ({ list }: { list: string[][] }) => <dl className="keys">{list.map(([k, v]) => <div key={k}><dt>{t(`help.k.${k}`)}</dt><dd>{t(`help.${v}`)}</dd></div>)}</dl>
  return <Dialog title={t('dialog.help')} onClose={close} wide><div className="columns"><Section title={t('help.mouse')}><Rows list={MOUSE} /></Section><Section title={t('help.touch')}><Rows list={TOUCH} /></Section></div>
    <Section title={t('help.keys')}><dl className="keys two">{menus.flatMap(m => m.items).filter(i => i.key).map(i => <div key={i.label}><dt><kbd>{i.key}</kbd></dt><dd>{i.label}</dd></div>)}<div><dt><kbd>O</kbd></dt><dd>{t('panel.explorer')}</dd></div><div><dt><kbd>T</kbd></dt><dd>{t('help.trails')}</dd></div></dl></Section></Dialog>
}
const CREDITS: [string, string, string][] = [
  ['Solar System Scope', 'https://www.solarsystemscope.com/textures/', 'Planet textures, CC BY 4.0'], ['NASA SVS 4851', 'https://svs.gsfc.nasa.gov/4851', 'Deep Star Maps 2020, public domain'], ['NASA SVS 4720', 'https://svs.gsfc.nasa.gov/4720', 'Moon elevation (LOLA), public domain'], ['NASA 3D Resources', 'https://nasa3d.arc.nasa.gov/images', 'Moons and dwarf planets, public domain'],
  ['USGS Astrogeology', 'https://astrogeology.usgs.gov/', 'Mosaics of Mars, Mercury and moons, public domain'], ['NOAA NCEI', 'https://www.ncei.noaa.gov/products/etopo-global-relief-model', 'Relief of the Earth, public domain'], ['JPL Horizons', 'https://ssd.jpl.nasa.gov/horizons/', 'Positions and velocities'], ['Yale Bright Star Catalogue', 'http://tdc-www.harvard.edu/catalogs/bsc5.html', '9,000 background stars'],
  ['three.js · React · Zustand · idb · Lucide', 'https://threejs.org/', 'MIT / ISC libraries'], ['IBM Plex', 'https://www.ibm.com/plex/', 'Typeface, SIL OFL 1.1'],
]
export function About({ close }: { close: () => void }) {
  const { t } = useT(); return <Dialog title={t('dialog.about')} onClose={close}><p>{t('about.text')}</p><p>{t('about.limits')}</p><Section title={t('about.credits')}><ul className="credits">{CREDITS.map(([n, u, d]) => <li key={n}><a href={u} target="_blank" rel="noreferrer">{n}</a><span>{d}</span></li>)}</ul></Section></Dialog>
}
