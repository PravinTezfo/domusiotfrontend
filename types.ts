
export enum DeviceType {
  LIGHT = 'light',
  FAN = 'fan',
  TV = 'tv',
  AC = 'ac',
  HEATER = 'heater',
  WATER_PUMP = 'water_pump',
  PLUG_POINT = 'plug_point',
  OTHER = 'other'
}

export interface Device {
  id: string;
  name: string;
  type: DeviceType;
  isOn: boolean;
  value?: number; // Brightness, Speed, Temp
  isTransitioning?: boolean;
  timer?: {
    type: 'on' | 'off';
    time: string;
    active: boolean;
    repeatOn?: string[];
    onTime?: string;
    offTime?: string;
    fromDate?: string;
    endDate?: string;
    repeatWeekly?: boolean;
    activeDateRangeText?: string;
  };
  deviceStatus?: string;
  visible?: boolean; // port_Show_N from the device doc; false = hidden in the user app
}

export interface Room {
  id: string;
  name: string;
  icon: string;
  devices: Device[];
  deviceList?: string[]; // List of controller IDs
}

export interface HomeState {
  rooms: Room[];
  userName: string;
  email: string;
  isLoggedIn: boolean;
  role?: 'user' | 'admin';
  deviceIcons?: Record<string, string>;
  supportedTypes?: string[];
}
