// Turns a spoken/typed phrase into an ON/OFF command for a set of devices.
// Pure function (no React, no network) so it can be tested on its own.
//
// Rules (client trial feedback, Dec 2026):
// - A device is switched only when its name is said exactly. "turn on light" switches a port
//   named "Light", never "Bunker light", "Tube light" or "Table light". "lamp" is not "light".
// - Nothing is switched ON in bulk: "turn on all", "turn on everything", "turn on all lights",
//   "turn on hall" are refused. Bulk OFF still works ("turn off all lights", "turn off hall").
// - On a room page only that room's ports can be controlled.
import { Device, Room } from '../../types';

export type VoiceCommand =
  | { ok: true; on: boolean; deviceIds: string[]; summary: string }
  | { ok: false; reason: string };

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6',
  seven: '7', eight: '8', nine: '9', ten: '10', first: '1', second: '2', third: '3',
};

const ON_PHRASES = ['turn on', 'switch on', 'power on', 'put on'];
const OFF_PHRASES = ['turn off', 'switch off', 'power off', 'shut down', 'shut off'];
const ON_WORDS = ['on', 'start', 'enable', 'activate'];
const OFF_WORDS = ['off', 'stop', 'disable', 'deactivate', 'shutdown'];
const EVERYTHING_WORDS = ['everything', 'all devices', 'every device', 'whole house', 'entire house', 'all'];

// Words that can surround a device or room name without being part of it
const FILLER_WORDS = new Set([
  ...ON_PHRASES.flatMap((p) => p.split(' ')), ...OFF_PHRASES.flatMap((p) => p.split(' ')),
  ...ON_WORDS, ...OFF_WORDS, ...EVERYTHING_WORDS.flatMap((p) => p.split(' ')),
  'the', 'a', 'an', 'in', 'at', 'of', 'my', 'please', 'and', 'room', 'rooms', 'house', 'home',
  'every', 'thing', 'things', 'now', 'up', 'down', 'can', 'you', 'could', 'would', 'kindly', 'for', 'me',
]);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\ba\.?\s?c\b\.?/g, 'ac')       // "a.c." / "a c" -> ac
    .replace(/\bt\.?\s?v\b\.?/g, 'tv')       // "t.v." -> tv
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => NUMBER_WORDS[w] ?? w)
    .join(' ');
}

// Whole-word / whole-phrase match, so "ac" does not match "back"
const has = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `);
const hasAny = (text: string, phrases: string[]) => phrases.some((p) => has(text, p));
const removePhrase = (text: string, phrase: string) =>
  ` ${text} `.replace(` ${phrase} `, ' ').trim().replace(/\s+/g, ' ');

function detectState(text: string): boolean | null {
  const onPhrase = hasAny(text, ON_PHRASES);
  const offPhrase = hasAny(text, OFF_PHRASES);
  if (onPhrase !== offPhrase) return onPhrase;

  const onWord = hasAny(text, ON_WORDS);
  const offWord = hasAny(text, OFF_WORDS);
  if (onWord !== offWord) return onWord;
  return null; // neither, or both: ambiguous
}

// Ways a room can be said: "Living Room" can also be "living"
function roomNames(room: Room): string[] {
  const name = normalize(room.name);
  if (!name) return [];
  const short = name.replace(/ room$/, '');
  return short !== name && short.length >= 4 ? [name, short] : [name];
}

function findRoom(text: string, rooms: Room[]): { room: Room; said: string } | null {
  // Longest name first so "Master Bedroom" wins over "Bedroom"
  const options = rooms
    .flatMap((room) => roomNames(room).map((said) => ({ room, said })))
    .sort((a, b) => b.said.length - a.said.length);
  return options.find(({ said }) => has(text, said)) || null;
}

// Words left after removing filler words, e.g. "to blight"
const leftoverWords = (text: string) => text.split(' ').filter((w) => w && !FILLER_WORDS.has(w)).join(' ');

const deviceRoom = (rooms: Room[], device: Device) => rooms.find((r) => (r.devices || []).includes(device)) || null;

export function parseVoiceCommand(phrase: string, rooms: Room[], currentRoomId?: string | null): VoiceCommand {
  const text = normalize(phrase);
  const currentRoom = rooms.find((r) => r.id === currentRoomId) || null;
  const scopeDevices: Device[] = (currentRoom ? [currentRoom] : rooms).flatMap((r) => r.devices || []);
  const example = scopeDevices[0]?.name.toLowerCase() || 'tube light';

  if (!text) return { ok: false, reason: `Say a command, for example "turn on ${example}".` };

  const on = detectState(text);
  if (on === null) {
    return { ok: false, reason: `Say "on" or "off", for example "turn off ${example}".` };
  }

  const saysEverything = hasAny(text, EVERYTHING_WORDS);
  if (on && saysEverything) {
    return { ok: false, reason: `Turning everything on at once isn't allowed. Say one device, like "turn on ${example}".` };
  }

  // 1. Device named exactly. After taking out the device name, only filler words and
  //    (on the home screen) a room name may be left: "turn on the tube light in hall".
  //    Skipped for "turn off all ...", which is the bulk OFF below.
  if (!saysEverything) {
    const matches = rooms
      .flatMap((r) => r.devices || [])
      .map((d) => ({ d, name: normalize(d.name), room: deviceRoom(rooms, d) }))
      .filter(({ name }) => name && has(text, name))
      .filter(({ name, room }) => {
        const rest = removePhrase(text, name);
        const said = findRoom(rest, rooms);
        if (said && said.room !== room) return false; // "hall light" said, this device is in bedroom
        return leftoverWords(said ? removePhrase(rest, said.said) : rest) === '';
      })
      .sort((a, b) => b.name.length - a.name.length);

    const inScope = matches.filter(({ room }) => !currentRoom || room === currentRoom);
    if (currentRoom && matches.length > 0 && inScope.length === 0) {
      const where = [...new Set(matches.map(({ room }) => room?.name).filter(Boolean))].join(' and ') || 'another room';
      return { ok: false, reason: `"${matches[0].d.name}" is in ${where}. From the ${currentRoom.name} page you can only control ${currentRoom.name} devices.` };
    }
    if (inScope.length > 0) {
      const longest = inScope[0].name;
      const picked = inScope.filter(({ name }) => name === longest);
      const roomsOfPicked = [...new Set(picked.map(({ room }) => room))];
      // Same name in several rooms (e.g. "port 1") and no room said: ask instead of guessing
      if (roomsOfPicked.length > 1) {
        const names = roomsOfPicked.map((r) => r?.name).filter(Boolean) as string[];
        return { ok: false, reason: `"${picked[0].d.name}" is in ${names.join(' and ')}. Say the room too, like "turn ${on ? 'on' : 'off'} ${names[0]} ${picked[0].d.name}".` };
      }
      const room = roomsOfPicked[0];
      const label = picked.length === 1 ? picked[0].d.name : `${picked.length} × ${picked[0].d.name}`;
      return { ok: true, on, deviceIds: picked.map(({ d }) => d.id), summary: `${label}${room && !currentRoom ? ` in ${room.name}` : ''}` };
    }
  }

  // A room said that isn't the room on screen
  const said = findRoom(text, rooms);
  if (currentRoom && said && said.room !== currentRoom) {
    return { ok: false, reason: `You're on the ${currentRoom.name} page, so voice only controls ${currentRoom.name} devices. Open ${said.room.name} to control its devices.` };
  }

  const groupRoom = said?.room ?? currentRoom;
  const groupDevices: Device[] = (groupRoom ? [groupRoom] : rooms).flatMap((r) => r.devices || []);
  const where = groupRoom ? ` in ${groupRoom.name}` : '';
  const rest = leftoverWords(said ? removePhrase(text, said.said) : text);

  // 2. Bulk OFF by word: "turn off all lights", "turn off all fans in hall". Matches the word in
  //    the device names, so "all lights" turns off "Tube light" and "Bunker light" but not "Table lamp".
  if (!on && saysEverything && rest) {
    const singular = rest.replace(/s$/, '');
    const hits = groupDevices.filter((d) => {
      const n = normalize(d.name);
      return has(n, rest) || has(n, singular);
    });
    if (hits.length === 0) return { ok: false, reason: `No "${rest}" found${where}.` };
    return { ok: true, on, deviceIds: hits.map((d) => d.id), summary: `all ${rest}${where}` };
  }

  // 3. Whole room or whole house, OFF only, and only when nothing else was said.
  //    A misheard device ("turn off hall to blight") must ask, not switch the whole room.
  if (!rest && (said || saysEverything)) {
    if (on) {
      return { ok: false, reason: `Turning a whole room on at once isn't allowed. Say one device, like "turn on ${groupDevices[0]?.name.toLowerCase() || example}".` };
    }
    if (groupDevices.length === 0) return { ok: false, reason: `No devices found${where}.` };
    return { ok: true, on, deviceIds: groupDevices.map((d) => d.id), summary: groupRoom ? `everything in ${groupRoom.name}` : 'everything' };
  }

  // 4. Nothing matched exactly: say what was heard and which names would work
  if (!rest) return { ok: false, reason: `Say which device, like "turn ${on ? 'on' : 'off'} ${example}".` };
  const heard = rest;
  const close = scopeDevices
    .filter((d) => heard.split(' ').some((w) => w.length > 2 && has(normalize(d.name), w.replace(/s$/, ''))))
    .map((d) => d.name.toLowerCase());
  const hint = close.length
    ? ` Say the full name: ${[...new Set(close)].slice(0, 4).map((n) => `"${n}"`).join(', ')}.`
    : ` Say the device name exactly, like "turn ${on ? 'on' : 'off'} ${example}".`;
  return { ok: false, reason: `No device named "${heard}"${currentRoom ? ` in ${currentRoom.name}` : ''}.${hint}` };
}
