/**
 * Kasutajaliidese tekstid. Uue keele lisamiseks lisa siia sõnastik ja LANGS massiivi kirje.
 * Võtmed, mida mõnes keeles pole, näidatakse eesti keeles.
 */
const et = {
  appTitle: 'Taktikaline kaardimäng',
  plan: 'Planeerimine', play: 'Mäng',
  // tegevusmenüü
  select: 'Vali ja nihuta', addSymbol: 'Lisa tingmärk', route: 'Marsruut', area: 'Mänguala',
  del: 'Kustuta', undo: 'Võta tagasi', redo: 'Tee uuesti', save: 'Salvesta fail', open: 'Ava fail',
  exportPng: 'Pilt (PNG)', print: 'Prindi', newPlan: 'Uus plaan',
  drawGroup: 'Joonista', planGroup: 'Plaan', fileGroup: 'Fail',
  g_boundary: 'Piirjoon', g_phase: 'Faasijoon', g_attack: 'Rünnakunool', g_axis: 'Peamine suund',
  g_area: 'Ala', g_objective: 'Eesmärk', g_minefield: 'Miiniväli', g_text: 'Tekst',
  // galerii
  gallery: 'Tingmärgid', search: 'Otsi…', affiliation: 'Pool', echelon: 'Suurus',
  aff_F: 'Oma', aff_H: 'Vastane', aff_N: 'Neutraalne', aff_U: 'Teadmata',
  // parem paneel
  props: 'Omadused', layers: 'Kihid', config: 'Seadistus', game: 'Mäng',
  nothingSelected: 'Vali kaardilt tingmärk või joonis, et selle omadusi muuta.',
  designation: 'Tähis', higher: 'Kõrgem üksus', info: 'Lisainfo', strength: 'Isikkoosseis',
  hq: 'Staap', coords: 'Asukoht (MGRS)', type: 'Tüüp', color: 'Värv', label: 'Nimi',
  c_b: 'Sinine', c_r: 'Punane', c_k: 'Must', vertices: 'Punktid',
  routePoints: 'Marsruudi punkte', clearRoute: 'Eemalda marsruut', inGame: 'Mängus',
  notInGame: 'Seda tingmärki mäng ei simuleeri, see on ainult kaardil.',
  addLayer: 'Lisa kiht', layerName: 'Kihi nimi', active: 'aktiivne',
  // seadistus
  basemap: 'Aluskaart', bm_foto: 'Aerofoto', bm_kaart: 'Põhikaart', bm_osm: 'OpenStreetMap',
  hybrid: 'Teed ja nimed aerofoto peal', symbolSize: 'Tingmärkide suurus', levels: 'Üksuse tasemed suumi järgi',
  levelsHelp: 'Iga tase on nähtav alates antud suumist. Väiksemal suumil liidetakse üksus järgmiseks suuremaks tasemeks.',
  zoomNow: 'Praegune suum', fromZoom: 'alates suumist', men: 'meest', showTerrain: 'Näita mängu maastikukihti',
  lang: 'Keel',
  l_ind: 'Üksikvõitleja', l_pair: 'Lahingpaar', l_team: 'Meeskond', l_half: 'Pooljagu', l_group: 'Grupp', l_squad: 'Jagu',
  // mänguala ja mäng
  areaHelp: 'Mängu ala on praegune kaardivaade (kuni 12 x 12 km). Rakendus loeb sealt metsad, veed, asulad ja teed.',
  setArea: 'Määra mänguala praegusest vaatest', scanning: 'Loen maastikku…', areaTooBig: 'Ala on liiga suur, suumi lähemale.',
  areaReady: 'Mänguala on valmis', scanFailed: 'Maastikku ei õnnestunud lugeda, kasutan lagedat maad.',
  duration: 'Mängu pikkus (min)', mySide: 'Sinu pool', vsAI: 'Mängi arvutivastase vastu',
  host: 'Loo mäng teisele arvutile', join: 'Liitu', joinCode: 'Mängu kood', needArea: 'Määra kõigepealt mänguala.',
  needUnits: 'Plaanis peab olema vähemalt üks oma ja üks vastase üksus mängualal.',
  waiting: 'Ootan teist mängijat. Anna talle see kood:', peerJoined: 'Teine mängija on ühendatud.',
  peerLeft: 'Teine mängija lahkus, mäng on pausil.', pause: 'Paus', resume: 'Jätka', speed: 'Kiirus',
  quit: 'Lõpeta mäng', events: 'Sündmused', score: 'Punktid', win: 'Võit!', lose: 'Kaotus', draw: 'Viik',
  noServer: 'Mänguserveriga ei saanud ühendust. Käivita see käsuga npm run dev.',
  reconnecting: 'Ühendus serveriga katkes. Ootan, kuni server tagasi tuleb…',
  reconnected: 'Ühendus taastus, mäng jätkub salvestatud kohast. Vajuta Jätka.',
  // käsud mängus
  orders: 'Käsud', move: 'Liigu', waypoint: 'Lisa vahepunkt', stop: 'Peatu', roe_free: 'Vaba tuli',
  roe_return: 'Enesekaitse', roe_hold: 'Tuli keelatud', smoke: 'Suits', myUnits: 'Minu üksused',
  orderHelp: 'Vali üksus, siis klõpsa kaardil sihtkohta. Tõstuklahviga lisad vahepunkti.',
  sideB: 'Sinine', sideR: 'Punane', hp: 'Tugevus',
  // kontod ja roll
  login: 'Logi sisse', register: 'Loo konto', createAccount: 'Loo konto', logout: 'Logi välja',
  username: 'Kasutajanimi', password: 'Parool', password2: 'Parool uuesti', passwordsDiffer: 'Paroolid ei ole samad.',
  emailOptional: 'E-posti aadress (valikuline)', noEmailHelp: 'E-posti pole vaja, aga unustatud parooli saab taastada ainult siia lisatud aadressi kaudu.',
  regClosedHelp: 'Uute kontode loomine on suletud. Konto saad admini käest.',
  setPassword: 'Pane parool', setPasswordHelp: 'Pane oma kontole parool (vähemalt 8 märki). Link kehtib ainult ühe korra.',
  newPassword: 'Uus parool', oldPassword: 'Praegune parool', changePassword: 'Vaheta parool', passwordChanged: 'Parool on vahetatud.',
  myAccount: 'Minu konto', saveBtn: 'Salvesta', saved: 'Salvestatud.', cancel: 'Tühista',
  chooseRole: 'Vali roll', chooseRoleHelp: 'Vali pool ja struktuurist, kes sa oled. Ülem juhib kõiki üksusi enda all, teised ametikohad näevad oma poolt.',
  pickNode: 'Vali puust üksus või ametikoht.', startAsRole: 'Alusta selles rollis', switchRole: 'Vaheta rolli',
  roleAdmin: 'Admin', youCommand: 'Sa juhid', observerOnly: 'See ametikoht ei käsuta üksusi: näed oma poole olukorda.',
  adminHelp: 'Admin näeb mängus mõlemat poolt ja juhib kõiki üksusi, pausi ja kiirust. Struktuuri muutmiseks vali pool ja puust üksus.',
  editOrg: 'Muuda (admin)', isLeader: 'On selle üksuse ülem (juhib kogu üksust)', addChild: 'Lisa alla', deleteNode: 'Kustuta koos alamüksustega',
  deleteSure: 'Kindel? Vajuta uuesti', accounts: 'Kontod', registrationOpen: 'Uusi kontosid saab ise luua',
  k_bn: 'Pataljon', k_coy: 'Kompanii', k_plt: 'Rühm', k_sqd: 'Jagu', k_pos: 'Ametikoht',
  orgUnit: 'Allub (mängus käsutab)', orgNone: '— pataljon (vaikimisi) —',
  players: 'Mängijad',
  err_badRequest: 'Vigane päring.', err_tooBig: 'Päring on liiga suur.', err_forbidden: 'Keelatud.', err_login: 'Logi uuesti sisse.',
  err_adminOnly: 'Ainult adminile.', err_regClosed: 'Uute kontode loomine on suletud.', err_tooMany: 'Liiga palju katseid, proovi mõne aja pärast uuesti.',
  err_badUsername: 'Kasutajanimi peab olema 3–64 märki: tähed, numbrid või . _ - @ +', err_shortPassword: 'Parool peab olema vähemalt 8 märki.',
  err_longPassword: 'Parool on liiga pikk.', err_badEmail: 'Vigane e-posti aadress.', err_userExists: 'Selline kasutajanimi on juba olemas.',
  err_badLogin: 'Vale kasutajanimi või parool.', err_badLink: 'Link on aegunud või juba kasutatud. Küsi adminilt uus.',
  err_wrongPassword: 'Praegune parool on vale.', err_badKind: 'Vigane tase.', err_noName: 'Nimi puudub.', err_notFound: 'Ei leitud.',
  err_selfAdmin: 'Enda adminiõigust ei saa ära võtta.', err_server: 'Serveri viga.', err_noNode: 'Sellist üksust ei ole.',
  err_badChild: 'Seda taset ei saa siia lisada.', err_rootDelete: 'Pataljoni ei saa kustutada.', err_noServer: 'Serveriga ei saanud ühendust.',
  err_badMessage: 'Vigane sõnum.', err_notInGame: 'Sa ei ole mängus.', err_chooseRole: 'Vali roll uuesti (struktuur on muutunud).',
  err_noGame: 'Sellise koodiga mängu ei ole.', err_noCommand: 'Sa ei käsuta seda üksust.', err_badOrder: 'Vigane käsk.',
  err_noMail: 'Serveris ei ole e-posti saatmist seadistatud.',
  showPassword: 'Näita parooli', hidePassword: 'Peida parool', usernameOrEmail: 'Kasutajanimi või e-posti aadress',
  forgot: 'Unustasid parooli?', forgotHelp: 'Saadame konto juurde registreeritud e-posti aadressile lingi uue parooli panemiseks.',
  sendLink: 'Saada link', forgotSent: 'Kui kontol on e-posti aadress, saatsime sinna lingi. Vaata ka rämpsposti kausta.',
};
export type Key = keyof typeof et;

const en: Partial<Record<Key, string>> = {
  appTitle: 'Tactical map game', plan: 'Planning', play: 'Game',
  select: 'Select and move', addSymbol: 'Add symbol', route: 'Route', area: 'Game area', del: 'Delete',
  undo: 'Undo', redo: 'Redo', save: 'Save file', open: 'Open file', exportPng: 'Image (PNG)', print: 'Print',
  newPlan: 'New plan', drawGroup: 'Draw', planGroup: 'Plan', fileGroup: 'File',
  g_boundary: 'Boundary', g_phase: 'Phase line', g_attack: 'Attack arrow', g_axis: 'Main effort',
  g_area: 'Area', g_objective: 'Objective', g_minefield: 'Minefield', g_text: 'Text',
  gallery: 'Symbols', search: 'Search…', affiliation: 'Affiliation', echelon: 'Echelon',
  aff_F: 'Friend', aff_H: 'Hostile', aff_N: 'Neutral', aff_U: 'Unknown',
  props: 'Properties', layers: 'Layers', config: 'Settings', game: 'Game',
  nothingSelected: 'Select a symbol or graphic on the map to edit it.',
  designation: 'Designation', higher: 'Higher formation', info: 'Additional info', strength: 'Personnel',
  hq: 'Headquarters', coords: 'Location (MGRS)', type: 'Type', color: 'Colour', label: 'Name',
  c_b: 'Blue', c_r: 'Red', c_k: 'Black', vertices: 'Points', routePoints: 'Route points',
  clearRoute: 'Remove route', inGame: 'In game', notInGame: 'The game does not simulate this symbol; it is map only.',
  addLayer: 'Add layer', layerName: 'Layer name', active: 'active',
  basemap: 'Base map', bm_foto: 'Aerial photo', bm_kaart: 'Topographic', bm_osm: 'OpenStreetMap',
  hybrid: 'Roads and names over aerial', symbolSize: 'Symbol size', levels: 'Unit levels by zoom',
  levelsHelp: 'Each level is shown from the given zoom. Below it the unit is merged into the next larger level.',
  zoomNow: 'Current zoom', fromZoom: 'from zoom', men: 'men', showTerrain: 'Show game terrain layer', lang: 'Language',
  l_ind: 'Individual', l_pair: 'Buddy pair', l_team: 'Team', l_half: 'Half squad', l_group: 'Group', l_squad: 'Squad',
  areaHelp: 'The game area is the current map view (up to 12 x 12 km). Forests, water, towns and roads are read from it.',
  setArea: 'Set game area from current view', scanning: 'Reading terrain…', areaTooBig: 'Area too large, zoom in.',
  areaReady: 'Game area ready', scanFailed: 'Could not read terrain, using open ground.',
  duration: 'Game length (min)', mySide: 'Your side', vsAI: 'Play against computer', host: 'Host game for another computer',
  join: 'Join', joinCode: 'Game code', needArea: 'Set the game area first.',
  needUnits: 'The plan needs at least one friendly and one hostile unit inside the game area.',
  waiting: 'Waiting for the other player. Give them this code:', peerJoined: 'The other player is connected.',
  peerLeft: 'The other player left, game paused.', pause: 'Pause', resume: 'Resume', speed: 'Speed', quit: 'End game',
  events: 'Events', score: 'Score', win: 'Victory!', lose: 'Defeat', draw: 'Draw',
  noServer: 'Could not reach the game server. Start it with npm run dev.',
  reconnecting: 'Lost connection to the server. Waiting for it to come back…',
  reconnected: 'Reconnected, the game continues from the saved point. Press Resume.',
  orders: 'Orders', move: 'Move', waypoint: 'Add waypoint', stop: 'Stop', roe_free: 'Fire at will',
  roe_return: 'Return fire', roe_hold: 'Hold fire', smoke: 'Smoke', myUnits: 'My units',
  orderHelp: 'Select a unit, then click the destination. Shift-click adds a waypoint.',
  sideB: 'Blue', sideR: 'Red', hp: 'Strength',
  login: 'Log in', register: 'Create account', createAccount: 'Create account', logout: 'Log out',
  username: 'Username', password: 'Password', password2: 'Password again', passwordsDiffer: 'Passwords do not match.',
  emailOptional: 'Email (optional)', noEmailHelp: 'No email needed, but a forgotten password can only be recovered through an address added here.',
  regClosedHelp: 'Sign-up is closed. Ask an admin for an account.',
  setPassword: 'Set password', setPasswordHelp: 'Set a password for your account (at least 8 characters). The link works only once.',
  newPassword: 'New password', oldPassword: 'Current password', changePassword: 'Change password', passwordChanged: 'Password changed.',
  myAccount: 'My account', saveBtn: 'Save', saved: 'Saved.', cancel: 'Cancel',
  chooseRole: 'Choose role', chooseRoleHelp: 'Pick a side and who you are in the structure. A leader commands all units below them; other positions see their side.',
  pickNode: 'Pick a unit or position in the tree.', startAsRole: 'Start in this role', switchRole: 'Switch role',
  roleAdmin: 'Admin', youCommand: 'You command', observerOnly: 'This position commands no units: you see your side\'s picture.',
  adminHelp: 'In a game the admin sees both sides and controls all units, pause and speed. To edit the structure pick a side and a unit in the tree.',
  editOrg: 'Edit (admin)', isLeader: 'Leads this unit (commands the whole unit)', addChild: 'Add below', deleteNode: 'Delete with sub-units',
  deleteSure: 'Sure? Click again', accounts: 'Accounts', registrationOpen: 'Anyone can create an account',
  k_bn: 'Battalion', k_coy: 'Company', k_plt: 'Platoon', k_sqd: 'Squad', k_pos: 'Position',
  orgUnit: 'Belongs to (commanded by)', orgNone: '— battalion (default) —',
  players: 'Players',
  err_badRequest: 'Bad request.', err_tooBig: 'Request too large.', err_forbidden: 'Forbidden.', err_login: 'Please log in again.',
  err_adminOnly: 'Admins only.', err_regClosed: 'Sign-up is closed.', err_tooMany: 'Too many attempts, try again later.',
  err_badUsername: 'Username must be 3–64 characters: letters, digits or . _ - @ +', err_shortPassword: 'Password must be at least 8 characters.',
  err_longPassword: 'Password is too long.', err_badEmail: 'Invalid email address.', err_userExists: 'That username is taken.',
  err_badLogin: 'Wrong username or password.', err_badLink: 'The link has expired or was already used. Ask an admin for a new one.',
  err_wrongPassword: 'Current password is wrong.', err_badKind: 'Invalid level.', err_noName: 'Name missing.', err_notFound: 'Not found.',
  err_selfAdmin: 'You cannot remove your own admin rights.', err_server: 'Server error.', err_noNode: 'No such unit.',
  err_badChild: 'That level cannot go here.', err_rootDelete: 'The battalion cannot be deleted.', err_noServer: 'Could not reach the server.',
  err_badMessage: 'Bad message.', err_notInGame: 'You are not in a game.', err_chooseRole: 'Choose your role again (the structure changed).',
  err_noGame: 'No game with that code.', err_noCommand: 'You do not command this unit.', err_badOrder: 'Invalid order.',
  err_noMail: 'Email sending is not set up on the server.',
  showPassword: 'Show password', hidePassword: 'Hide password', usernameOrEmail: 'Username or email',
  forgot: 'Forgot password?', forgotHelp: 'We send a link for setting a new password to the email address registered on the account.',
  sendLink: 'Send link', forgotSent: 'If the account has an email address, a link was sent. Check the spam folder too.',
};

export const LANGS = [
  { code: 'et', name: 'Eesti', dict: et as Partial<Record<Key, string>> },
  { code: 'en', name: 'English', dict: en },
];

let current = LANGS[0];
try {
  const saved = localStorage.getItem('tkm-lang');
  current = LANGS.find((l) => l.code === saved) ?? LANGS[0];
} catch { /* localStorage puudub */ }

export function t(k: Key): string {
  return current.dict[k] ?? et[k] ?? k;
}
export function lang() { return current.code; }
export function setLang(code: string) {
  current = LANGS.find((l) => l.code === code) ?? LANGS[0];
  try { localStorage.setItem('tkm-lang', current.code); } catch { /* */ }
}
