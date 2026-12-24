#!/usr/bin/env bash
# Downloads the public source pictures and data (about 200 MB) into raw-assets/. Only needed to rebuild public/textures and public/data.
#   bash scripts/fetch-assets.sh          download what is missing
#   bash scripts/fetch-assets.sh --check  only ask every server whether the file is still there
# Afterwards: node scripts/build-assets.mjs. Licences: docs/ASSETS.md.
set -u
cd "$(dirname "$0")/.." && mkdir -p raw-assets/tex raw-assets/nasa raw-assets/usgs && cd raw-assets
CHECK=${1:-}
get() { # url file
  if [ "$CHECK" = --check ]; then echo "$(curl -s -L -r 0-0 -o /dev/null --max-time 60 -w '%{http_code}' "$1") $2"; return; fi
  [ -s "$2" ] && { echo "have $2"; return; }
  curl -sfL --retry 3 --max-time 600 -o "$2.part" "$1" && mv "$2.part" "$2" && echo "ok   $2" || { rm -f "$2.part"; echo "FAIL $2  $1"; }
}
usgs() { get "https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/$1_simp_cyl.map&service=WMS&request=GetMap&version=1.1.1&layers=$2&styles=&srs=EPSG:4326&bbox=-180,-90,180,90&width=2048&height=1024&format=image/jpeg" "usgs/$3.jpg"; }

# Solar System Scope, CC BY 4.0
for f in 8k_{mercury,venus_surface,earth_daymap,earth_nightmap,earth_clouds,moon,mars,jupiter,saturn}.jpg 8k_saturn_ring_alpha.png 4k_venus_atmosphere.jpg 4k_{ceres,haumea,makemake,eris}_fictional.jpg 2k_{uranus,neptune}.jpg; do
  get "https://www.solarsystemscope.com/textures/download/$f" "tex/$f" &
done; wait

# NASA 3D Resources, public domain
for p in "Pluto - Charon" "Mars - Phobos" "Mars - Deimos" "Saturn - Mimas" "Saturn - Tethys" "Saturn - Dione" "Saturn - Rhea" "Saturn - Iapetus" "Uranus - Miranda" "Uranus - Ariel" "Uranus - Umbriel" "Uranus - Titania" "Uranus - Oberon"; do
  e=${p// /%20}; n=${p##* }; get "https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/$e/$e.jpg" "nasa/${n,,}.jpg" &
done; wait

# USGS Astrogeology map server, public domain
usgs mars/mars MOLA_color mars_molacolor & usgs jupiter/io SSI_VGR_color io & usgs jupiter/europa GALILEO_VOYAGER europa & usgs jupiter/ganymede GALILEO_VOYAGER ganymede & usgs jupiter/callisto GALILEO_VOYAGER callisto & wait
usgs saturn/titan CASSINI titan & usgs saturn/enceladus CASSINI_100m enceladus & usgs pluto/pluto NEWHORIZONS_PLUTO_MOSAIC pluto & usgs neptune/triton TRITON_VOYAGER2 triton & usgs asteroid_belt/vesta Dawn_HAMO_global vesta & wait

# NASA Scientific Visualization Studio (Milky Way 4851, lunar elevation 4720), NOAA elevation of the Earth, Yale Bright Star Catalogue
get https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k.exr nasa/milkyway.exr &
get https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/ldem_16_uint.tif nasa/moon_elev.tif &
get "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer/exportImage?bbox=-180,-90,180,90&bboxSR=4326&imageSR=4326&size=4096,2048&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image" usgs/earth_elev.tif &
get http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz nasa/bsc5.dat.gz &
wait
