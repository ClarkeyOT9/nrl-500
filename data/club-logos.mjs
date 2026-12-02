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
const stickPng = 'https://assets.stickpng.com/images/';
const wikimedia = 'https://upload.wikimedia.org/wikipedia/en/';
const thumbnails = 'https://thumb.wikimedia.org/wikipedia/en/thumb/';
const earlyLogos = {
  'all-clubs': 'https://1000logos.net/wp-content/uploads/2021/10/NRL-Logo-2007.png',
  broncos: 'https://1000logos.net/wp-content/uploads/2019/08/Brisbane-Broncos-Logo-2000-500x313.png',
  bulldogs: 'https://logolook.net/wp-content/uploads/2023/12/Canterbury-Bankstown-Bulldogs-Logo-1998.png',
  cowboys: `${stickPng}623c9ef99672bdbccc6e73d0.png`,
  dragons: `${stickPng}623c9d6f9672bdbccc6e73c2.png`,
  eels: 'https://logolook.net/wp-content/uploads/2022/08/Parramatta-Eels-Logo-2004.png',
  knights: 'https://www.northsydneybears.com.au/web/wp-content/uploads/2016/08/sl-20180209-newcastle-knights-logo-400px.png',
  manly: `${wikimedia}8/81/Manly-Warringah_Sea_Eagles_logo.svg`,
  panthers: `${wikimedia}a/a1/Penrith_Panthers_logo_%282000-2012%29.svg`,
  rabbitohs: 'https://www.pngfind.com/pngs/b/409-4092748_the-wiggles-logo-png.png',
  raiders: `${thumbnails}0/02/Canberra_Raiders_logo_%28used_2000-2019%29.svg/120px-Canberra_Raiders_logo_%28used_2000-2019%29.svg.png`,
  roosters: CLUB_LOGOS.roosters,
  sharks: CLUB_LOGOS.sharks,
  storm: `${thumbnails}7/7c/Melbourne_Storm_logo_%28used_1998-2017%29.svg/120px-Melbourne_Storm_logo_%28used_1998-2017%29.svg.png`,
  tigers: 'https://1000logos.net/wp-content/uploads/2021/10/Wests-Tigers-Logo-2005-500x281.png',
  titans: 'https://1000logos.net/wp-content/uploads/2019/08/Gold-Coast-Titans-Logo-2007-500x281.png',
  warriors: 'https://1000logos.net/wp-content/uploads/2019/08/New-Zealand-Warriors-Logo-2002.png',
};
const eraLogos = {
  '1998-2009': earlyLogos,
  '2010-2019': {
    ...earlyLogos,
    'all-clubs': 'https://1000logos.net/wp-content/uploads/2021/10/NRL-Logo-2013.png',
    broncos: `${wikimedia}a/ad/Brisbane_Broncos_logo.svg`,
    bulldogs: `${stickPng}623c9faa9672bdbccc6e73d5.png`,
    eels: `${wikimedia}4/46/Parramatta_Eels_logo.svg`,
    panthers: `${thumbnails}1/1b/Penrith_Panthers_logo_%282013-2018%29.png/120px-Penrith_Panthers_logo_%282013-2018%29.png`,
    rabbitohs: `${stickPng}623c9e0b9672bdbccc6e73c8.png`,
    storm: `${thumbnails}e/ea/MelbourneStorm2018logo.svg/120px-MelbourneStorm2018logo.svg.png`,
  },
};

export function clubLogoUrl(id, era = 'all') {
  return eraLogos[era]?.[id] ?? (id === 'all-clubs' ? ALL_CLUB_LOGO : CLUB_LOGOS[id]);
}
