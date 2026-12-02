// Badge URLs from https://www.nrl.com/clubs/.
export const CLUB_LOGOS = {
  broncos: 'https://www.nrl.com/.theme/broncos/badge-light.svg?bust=202607140542',
  bulldogs: 'https://www.nrl.com/.theme/bulldogs/badge-light.svg?bust=202510310458',
  cowboys: 'https://www.nrl.com/.theme/cowboys/badge-light.svg?bust=202611260327',
  dolphins: 'https://www.nrl.com/.theme/dolphins/badge-light.svg?bust=202611260327',
  dragons: 'https://www.nrl.com/.theme/dragons/badge-light.svg?bust=202602250432',
  eels: 'https://www.nrl.com/.theme/eels/badge-light.svg?bust=202610280144',
  knights: 'https://www.nrl.com/.theme/knights/badge-light.svg?bust=202611262206',
  manly: 'https://www.nrl.com/.theme/sea-eagles/badge-light.svg?bust=202611260327',
  panthers: 'https://www.nrl.com/.theme/panthers/badge-light.svg?bust=202611260327',
  rabbitohs: 'https://www.nrl.com/.theme/rabbitohs/badge-light.svg?bust=202611260327',
  raiders: 'https://www.nrl.com/.theme/raiders/badge-light.svg?bust=202611260327',
  roosters: 'https://www.nrl.com/.theme/roosters/badge.svg?bust=202611260327',
  sharks: 'https://www.nrl.com/.theme/sharks/badge-light.svg?bust=202611260327',
  storm: 'https://www.nrl.com/.theme/storm/badge-light.svg?bust=202611260327',
  tigers: 'https://www.nrl.com/.theme/wests-tigers/badge-light.svg?bust=202611260327',
  titans: 'https://www.nrl.com/.theme/titans/badge-light.svg?bust=202611050602',
  warriors: 'https://www.nrl.com/.theme/warriors/badge-light.svg?bust=202611260327',
};

export const ALL_CLUB_LOGO = 'https://www.nrl.com/.theme/nrl/badge.svg?bust=202612020254';

// Representative marks from each era. See docs/artwork-sources.md for dates.
const archive = 'https://www.nrl.galahs.com.au/001/logos/';
const wikimedia = 'https://upload.wikimedia.org/wikipedia/en/';
const thumbnails = 'https://thumb.wikimedia.org/wikipedia/en/thumb/';
const earlyLogos = {
  broncos: `${archive}brisbane_2000.jpg`,
  bulldogs: `${archive}canterbury_2005.jpg`,
  cowboys: `${archive}cowboys_2003.jpg`,
  dragons: `${archive}stgeorge_1999.jpg`,
  eels: `${archive}eels_2004.jpg`,
  knights: `${archive}newcastle_2008.jpg`,
  manly: `${wikimedia}8/81/Manly-Warringah_Sea_Eagles_logo.svg`,
  panthers: `${wikimedia}a/a1/Penrith_Panthers_logo_%282000-2012%29.svg`,
  rabbitohs: `${archive}souths_2008.jpg`,
  raiders: `${thumbnails}0/02/Canberra_Raiders_logo_%28used_2000-2019%29.svg/120px-Canberra_Raiders_logo_%28used_2000-2019%29.svg.png`,
  roosters: `${archive}roosters_2000.jpg`,
  sharks: `${archive}cronulla_2004.jpg`,
  storm: `${thumbnails}7/7c/Melbourne_Storm_logo_%28used_1998-2017%29.svg/120px-Melbourne_Storm_logo_%28used_1998-2017%29.svg.png`,
  tigers: `${archive}wests_2005.jpg`,
  titans: `${archive}goldcoast_2007.jpg`,
  warriors: `${archive}warriors_2001.jpg`,
};
const eraLogos = {
  '1998-2009': earlyLogos,
  '2010-2019': {
    ...earlyLogos,
    broncos: `${wikimedia}a/ad/Brisbane_Broncos_logo.svg`,
    bulldogs: `${archive}canterbury_2010.jpg`,
    eels: `${wikimedia}4/46/Parramatta_Eels_logo.svg`,
    panthers: `${thumbnails}1/1b/Penrith_Panthers_logo_%282013-2018%29.png/120px-Penrith_Panthers_logo_%282013-2018%29.png`,
    storm: `${thumbnails}e/ea/MelbourneStorm2018logo.svg/120px-MelbourneStorm2018logo.svg.png`,
  },
};

export function clubLogoUrl(id, era = 'all') {
  return eraLogos[era]?.[id] ?? CLUB_LOGOS[id];
}
