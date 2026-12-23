#!/usr/bin/env bash
# KIHT: TÖÖRIIST (serveris käsurealt). Teeb GeoTIFF-ist mängule sobiva MBTiles faili enda kaartide kausta.
# Fail ei lahku serverist: teisendus käib konteineris, millel võrku ei ole.
#   tools/kaart-import.sh korgus maapind.tif [nimi]    kõrgusmudel (üks kanal, kõrgus meetrites)
#   tools/kaart-import.sh kaart  aluskaart.tif [nimi]  tavaline kaart (värvipilt)
# Mitu lehte korraga: tee enne üks virtuaalne fail (gdalbuildvrt) või anna kaust, kus on .tif failid.
set -euo pipefail
kind=${1:-}; src=${2:-}
[[ $kind == korgus || $kind == kaart ]] && [[ -e $src ]] || { sed -n '4,6p' "$0"; exit 1; }
out=${MAPS_DIR:-/srv/data/kaardimang-kaardid}; name=${3:-$(basename "${src%.*}")}; name=$(tr -c 'A-Za-z0-9_-' '_' <<<"$name" | sed 's/_*$//')
[[ $kind == korgus && $name != korgus* ]] && name="korgus-$name"
mkdir -p "$out"; chmod 700 "$out"; src=$(realpath "$src"); work=$(mktemp -d "$out/.too-XXXXXX"); trap 'rm -rf "$work"' EXIT
docker run --rm --network none --user "$(id -u):$(id -g)" -v "$src:/in:ro" -v "$work:/w" -w /w -e KIND="$kind" -e NAME="$name" "${GDAL_IMAGE:-ghcr.io/osgeo/gdal:ubuntu-small-3.10.0}" bash -euc '
  in=/in; if [ -d /in ]; then gdalbuildvrt -q all.vrt /in/*.tif; in=all.vrt; fi
  if [ $KIND = korgus ]; then
    gdalwarp -q -t_srs EPSG:3857 -r bilinear -ot Float32 -dstnodata -32768 "$in" dem.tif
    # Terrarium: korgus = R * 256 + G + B / 256 - 32768; andmeteta koht on nullis
    f() { gdal_calc.py --quiet -A dem.tif --NoDataValue=none --type=Byte --outfile=$1.tif --calc="$2"; }
    V="(where(A<-1000,0,A)+32768.0)"
    f r "floor($V/256)"; f g "floor($V)%256"; f b "floor(($V%1)*256)"
    gdalbuildvrt -q -separate rgb.vrt r.tif g.tif b.tif
    gdal_translate -q -of MBTILES -colorinterp red,green,blue -co TILE_FORMAT=PNG -co RESAMPLING=NEAREST rgb.vrt out.mbtiles
    gdaladdo -q -r nearest out.mbtiles 2 4 8 16 32
  else
    gdalwarp -q -t_srs EPSG:3857 -r cubic -dstalpha "$in" map.tif
    gdal_translate -q -of MBTILES -co TILE_FORMAT=PNG map.tif out.mbtiles
    gdaladdo -q -r average out.mbtiles 2 4 8 16 32
  fi'
python3 - "$work/out.mbtiles" "$kind" "$name" <<'P'
import sqlite3, sys
d = sqlite3.connect(sys.argv[1])
d.execute("DELETE FROM metadata WHERE name IN ('name', 'encoding')")
d.execute("INSERT INTO metadata (name, value) VALUES ('name', ?)", (sys.argv[3],))
if sys.argv[2] == 'korgus': d.execute("INSERT INTO metadata (name, value) VALUES ('encoding', 'terrarium')")
d.commit()
P
mv "$work/out.mbtiles" "$out/$name.mbtiles"; chmod 600 "$out/$name.mbtiles"
echo "Valmis: $out/$name.mbtiles. Mäng leiab faili ise üles, ava leht uuesti."
