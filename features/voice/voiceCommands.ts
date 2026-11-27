// Turns a spoken/typed phrase into an ON/OFF command for a set of devices.
// Pure function (no React, no network) so it can be tested on its own.
import { Device, DeviceType, Room } from '../../types';

export type VoiceCommand =
  | { ok: true; on: boolean; deviceIds: string[]; summary: string }
  | { ok: false; reason: string };

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6',
  seven: '7', eight: '8', nine: '9', ten: '10', first: '1', second: '2', third: '3',
};

// Words that identify a device type when no device is named exactly
const TYPE_WORDS: Array<{ type: DeviceType; words: string[]; label: string }> = [
  { type: DeviceType.LIGHT, label: 'lights', words: ['light', 'lights', 'bulb', 'bulbs', 'lamp', 'lamps', 'led', 'leds'] },
  { type: DeviceType.FAN, label: 'fans', words: ['fan', 'fans'] },
  { type: DeviceType.TV, label: 'TV', words: ['tv', 'television', 'tvs'] },
  { type: DeviceType.AC, label: 'AC', words: ['ac', 'acs', 'air conditioner', 'air conditioners', 'aircon'] },
  { type: DeviceType.HEATER, label: 'heater', words: ['heater', 'heaters', 'geyser', 'geysers', 'water heater'] },
  { type: DeviceType.WATER_PUMP, label: 'pump', words: ['pump', 'pumps', 'motor', 'water pump'] },
  { type: DeviceType.PLUG_POINT, label: 'plug points', words: ['plug', 'plugs', 'socket', 'sockets', 'plug point', 'plug points', 'charger'] },
];

const GENERIC_NAMES = new Set(TYPE_WORDS.flatMap((t) => t.words));

const ON_PHRASES =['turn on', 'switch on', 'power on', 'put on'];
const OFF_PHRASES = ['turn off', 'switch off', 'power off', 'shut down', 'shut off'];
const ON_WORDS = ['on', 'start', 'enable', 'activate'];
const OFF_WORDS = ['off', 'stop', 'disable', 'deactivate', 'shutdown'];
const EVERYTHING_WORDS = ['everything', 'all devices', 'every device', 'whole house', 'entire house', 'all'];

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

function detectState(text: string): boolean | null {
  const onPhrase = hasAny(text, ON_PHRASES);
  const offPhrase = hasAny(text, OFF_PHRASES);
  if (onPhrase !== offPhrase) return onPhrase;

  const onWord = hasAny(text, ON_WORDS);
  const offWord = hasAny(text, OFF_WORDS);
  if (onWord !== offWord) return onWord;
  return null; // neither, or both: ambiguous
}

function findRoom(text: string, rooms: Room[]): Room | null {
  // Longest name first so "Master Bedroom" wins over "Bedroom"
  const sorted = [...rooms].sort((a, b) => b.name.length - a.name.length);
  for (const room of sorted) {
    const name = normalize(room.name);
    if (!name) continue;
    if (has(text, name)) return room;
    // "Living Room" can be said as "living"
    const short = name.replace(/ room$/, '');
    if (short !== name && short.length >= 4 && has(text, short)) return room;
  }
  return null;
}

// Words that can surround a room / "everything" command without naming a device
const FILLER_WORDS = new Set([
  ...ON_PHRASES.flatMap((p) => p.split(' ')), ...OFF_PHRASES.flatMap((p) => p.split(' ')),
  ...ON_WORDS, ...OFF_WORDS, ...EVERYTHING_WORDS.flatMap((p) => p.split(' ')),
  'the', 'a', 'an', 'in', 'at', 'of', 'my', 'please', 'and', 'room', 'rooms', 'house', 'home', 'every', 'thing', 'things', 'now', 'up', 'down',
]);

// Words left after removing the room name and filler words, e.g. "to blight"
function leftoverWords(text: string, room: Room | null): string {
  const roomWords = new Set(room ? normalize(room.name).split(' ') : []);
  return text.split(' ').filter((w) => !FILLER_WORDS.has(w) && !roomWords.has(w)).join(' ');
}

export function parseVoiceCommand(phrase: string, rooms: Room[], currentRoomId?: string | null): VoiceCommand {
  const text = normalize(phrase);
  if (!text) return { ok: false, reason: 'Say a command, for example "turn on hall light".' };

  const on = detectState(text);
  if (on === null) {
    return { ok: false, reason: `Say "on" or "off", for example "turn off ${rooms[0]?.name || 'hall'} fan".` };
  }

  const namedRoom = findRoom(text, rooms);
  const saysEverything = hasAny(text, EVERYTHING_WORDS);
  const currentRoom = rooms.find((r) => r.id === currentRoomId) || null;

  // Scope: a room you name > "everything/all" means the whole house > the room on screen > whole house
  const scopeRoom = namedRoom ?? (saysEverything ? null : currentRoom);
  const scopeDevices: Device[] = (scopeRoom ? [scopeRoom] : rooms).flatMap((r) => r.devices || []);
  const where = scopeRoom ? ` in ${scopeRoom.name}` : '';

  // 1. Device named exactly, e.g. "tube light", "port 3" (longest names first).
  //    A name that is only a type word ("Light", "Fan") is handled as a type below.
  const named = scopeDevices
    .map((d) => ({ d, name: normalize(d.name) }))
    .filter(({ name }) => name && !GENERIC_NAMES.has(name) && has(text, name))
    .sort((a, b) => b.name.length - a.name.length);
  if (named.length > 0) {
    const longest = named[0].name;
    // drop shorter names contained in the longest one ("light" inside "tube light")
    const picked = named.filter(({ name }) => name === longest || !has(longest, name)).map(({ d }) => d);

    // Same name in several rooms (e.g. "port 1") and no room said: ask instead of guessing
    if (!scopeRoom && !saysEverything) {
      const roomNames = rooms.filter((r) => (r.devices || []).some((d) => picked.includes(d))).map((r) => r.name);
      if (roomNames.length > 1) {
        return { ok: false, reason: `"${picked[0].name}" is in ${roomNames.join(' and ')}. Say the room too, like "turn ${on ? 'on' : 'off'} ${roomNames[0]} ${picked[0].name}".` };
      }
    }

    const label = picked.length === 1 ? picked[0].name : `${picked.length} devices`;
    return { ok: true, on, deviceIds: picked.map((d) => d.id), summary: `${label}${where}` };
  }

  // 2. Device type, e.g. "lights", "fans", "ac"
  const types = TYPE_WORDS.filter((t) => hasAny(text, t.words));
  if (types.length > 0) {
    const wanted = new Set(types.map((t) => t.type));
    const matches = scopeDevices.filter((d) => wanted.has(d.type));
    const label = types.map((t) => t.label).join(' and ');
    if (matches.length === 0) return { ok: false, reason: `No ${label} found${where}.` };
    const summary = matches.length === 1 ? matches[0].name : `${scopeRoom ? '' : 'all '}${label}`;
    return { ok: true, on, deviceIds: matches.map((d) => d.id), summary: `${summary}${where}` };
  }

  // 3. Whole room or whole house - only when nothing else was said. A misheard
  //    device ("turn on hall to blight") must ask, not switch the whole room.
  if (namedRoom || saysEverything) {
    const unknown = leftoverWords(text, namedRoom);
    if (unknown) {
      return {
        ok: false,
        reason: `Couldn't find "${unknown}"${where}. Say the device name, like "turn ${on ? 'on' : 'off'} ${scopeRoom?.name || rooms[0]?.name || 'hall'} ${scopeDevices[0]?.name || 'light'}".`,
      };
    }
    if (scopeDevices.length === 0) return { ok: false, reason: `No devices found${where}.` };
    return { ok: true, on, deviceIds: scopeDevices.map((d) => d.id), summary: scopeRoom ? `everything in ${scopeRoom.name}` : 'everything' };
  }

  return {
    ok: false,
    reason: `Couldn't find a device or room in "${phrase.trim()}". Try a room or device name, like "turn on ${rooms[0]?.name || 'hall'} light".`,
  };
}
