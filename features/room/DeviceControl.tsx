import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Device, DeviceType } from '../../types';
import { useHome } from '../../context/HomeContext';
import { Header, MobileContainer } from '../../components/Layout';

interface DeviceControlProps {
  device: Device;
  onToggle: (id: string) => void;
  onSetTimer: (
    id: string,
    timerDetails: {
      onTime: string;
      offTime: string;
      fromDate: string;
      endDate: string;
      repeatWeekly: boolean;
      repeatOn: string[];
      active: boolean;
      durationMin?: number;
    }
  ) => void | Promise<void>;
  onUpdate: (id: string, updates: Partial<Device>) => void;
}

const GEYSER_PRESETS = [1, 2, 5, 10, 15, 20]; // schedule page run time, ascending
const GEYSER_MAX_MINUTES = 30;

// Geyser and water pump are set by the admin only, so users can't pick them when editing a port
const ADMIN_ONLY_TYPES = ['heater', 'water_pump', 'geyser', 'pump', 'water pump'];

// "HH:mm" + minutes -> "HH:mm" (wraps past midnight)
const addMinutesHHmm = (hhmm: string, minutes: number): string => {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const AUTO_OFF_DEFAULT_SEC = 15 * 60;
const AUTO_PRESETS = [1, 2, 5, 10, 15, 20]; // minutes, shown in this order
const mmss = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

// Helpers for Date & Time Conversion
// Local calendar date (YYYY-MM-DD); toISOString() would give the UTC date, a day behind before 05:30 IST
const localDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const getTodayStr = () => localDateStr(new Date());

const getFutureDateStr = (daysAhead: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return localDateStr(d);
};

const getCurrentTimeStr = (): string => {
  const d = new Date();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

const getFutureTimeStr = (hoursAhead: number): string => {
  const d = new Date();
  d.setHours(d.getHours() + hoursAhead);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

const createLocalCalendarDate = (dateStr: string): Date => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const format12HourStr = (time24: string | undefined): string => {
  if (!time24) return '';
  const parts = time24.split(':');
  if (parts.length < 2) return time24;
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  const displayMinutes = String(minutes).padStart(2, '0');
  return `${String(displayHours).padStart(2, '0')}.${displayMinutes}${ampm}`;
};

const formatDateDisplay = (dateStr: string): { label: string; dayName: string } => {
  if (!dateStr) return { label: '', dayName: '' };
  const d = createLocalCalendarDate(dateStr);
  if (isNaN(d.getTime())) return { label: '', dayName: '' };
  
  const day = String(d.getDate()).padStart(2, '0');
  const actualMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = actualMonths[d.getMonth()];
  const yearShort = String(d.getFullYear()).slice(-2);
  
  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayName = daysOfWeek[d.getDay()];
  
  return {
    label: `${day}-${monthName}-${yearShort}`,
    dayName
  };
};

const calculateDaysDiff = (fromDateStr: string, endDateStr: string): string => {
  if (!fromDateStr || !endDateStr) return '';
  const from = createLocalCalendarDate(fromDateStr);
  const end = createLocalCalendarDate(endDateStr);
  if (isNaN(from.getTime()) || isNaN(end.getTime())) return '';
  const diffTime = end.getTime() - from.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return '0 days';
  return `${diffDays} days`;
};

const constructDateTimeString = (dateStr: string, timeStr: string): string => {
  const [year, month, day] = dateStr.split('-');
  return `${day}-${month}-${year} ${timeStr}`;
};

const normalizeKey = (key: string) => key.replace(/\s+/g, '_');

// Helper to parse HH:mm (24h) to 12h parts
const parseTime24To12Parts = (time24: string) => {
  if (!time24) return { hour: '12', minute: '00', ampm: 'AM' };
  const parts = time24.split(':');
  if (parts.length < 2) return { hour: '12', minute: '00', ampm: 'AM' };
  let h = parseInt(parts[0], 10);
  const m = parts[1].padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const hourStr = String(h).padStart(2, '0');
  return { hour: hourStr, minute: m, ampm };
};

// Helper to format 12h parts back to HH:mm (24h)
const format12PartsTo24 = (hour: string, minute: string, ampm: string): string => {
  let h = parseInt(hour, 10);
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${minute.padStart(2, '0')}`;
};

// Unified Custom Time Picker component with centered popup
const CustomTimePicker = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  const { hour, minute, ampm } = useMemo(() => parseTime24To12Parts(value), [value]);

  const handleHourChange = (newHour: string) => {
    onChange(format12PartsTo24(newHour, minute, ampm));
  };

  const handleMinuteChange = (newMinute: string) => {
    onChange(format12PartsTo24(hour, newMinute, ampm));
  };

  const handleAmPmChange = (newAmPm: string) => {
    onChange(format12PartsTo24(hour, minute, newAmPm));
  };

  const hours = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

  const formattedTime = useMemo(() => {
    const { hour, minute, ampm } = parseTime24To12Parts(value);
    return `${hour}:${minute} ${ampm}`;
  }, [value]);

  return (
    <div className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full bg-slate-950 text-white font-bold text-xs sm:text-sm px-2 py-2 rounded-xl border border-slate-700 hover:border-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition text-center flex items-center justify-between"
      >
        <span className="flex-1 truncate text-center font-bold tracking-tight">{formattedTime}</span>
        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-indigo-400 ml-1 flex-shrink-0">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/75">
          <div className="fixed inset-0" onClick={() => setIsOpen(false)} />
          <div className="relative w-full max-w-[270px] bg-slate-950 border border-slate-800 rounded-2xl p-5 shadow-2xl z-[160] animate-in fade-in zoom-in-95 duration-150 flex flex-col gap-4 font-sans text-center">
            <div>
              <h5 className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">{label}</h5>
              <p className="text-[10px] text-slate-500 mt-0.5">Select trigger time</p>
            </div>
            
            <div className="flex gap-2.5 items-center justify-center bg-slate-900/90 p-3.5 rounded-xl border border-slate-800">
              {/* Hour Select */}
              <div className="flex flex-col items-center">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider mb-1">Hour</span>
                <select 
                  value={hour}
                  onChange={(e) => handleHourChange(e.target.value)}
                  className="bg-slate-950 text-white font-extrabold text-base focus:outline-none cursor-pointer p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-center [color-scheme:dark]"
                >
                  {hours.map(h => <option key={h} value={h} className="bg-slate-950 text-white">{h}</option>)}
                </select>
              </div>

              <span className="text-slate-600 font-extrabold text-lg self-end mb-1">:</span>

              {/* Minute Select */}
              <div className="flex flex-col items-center">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider mb-1">Min</span>
                <select 
                  value={minute}
                  onChange={(e) => handleMinuteChange(e.target.value)}
                  className="bg-slate-950 text-white font-extrabold text-base focus:outline-none cursor-pointer p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-center [color-scheme:dark]"
                >
                  {minutes.map(m => <option key={m} value={m} className="bg-slate-950 text-white">{m}</option>)}
                </select>
              </div>

              {/* AM/PM Select */}
              <div className="flex flex-col items-center ml-1">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider mb-1">AM/PM</span>
                <select 
                  value={ampm}
                  onChange={(e) => handleAmPmChange(e.target.value)}
                  className="bg-slate-950 text-indigo-400 font-black text-sm focus:outline-none cursor-pointer p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-center [color-scheme:dark]"
                >
                  <option value="AM" className="bg-slate-950 text-white">AM</option>
                  <option value="PM" className="bg-slate-950 text-white">PM</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 active:scale-95 transition text-white font-extrabold rounded-xl text-xs shadow-md shadow-indigo-600/20"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// Unified Custom Date Picker component with centered popup
const CustomDatePicker = ({ 
  value, 
  onChange, 
  minDateStr,
  label
}: { 
  value: string; 
  onChange: (v: string) => void; 
  minDateStr?: string;
  label: string;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  
  const date = useMemo(() => {
    if (!value) return new Date();
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [value]);

  const [currentYear, setCurrentYear] = useState(date.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(date.getMonth()); // 0-11

  useEffect(() => {
    if (value) {
      const [y, m] = value.split('-').map(Number);
      setCurrentYear(y);
      setCurrentMonth(m - 1);
    }
  }, [value]);

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();

  const days = [];
  for (let i = 0; i < firstDayIndex; i++) {
    days.push(null);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    days.push(i);
  }

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(prev => prev - 1);
    } else {
      setCurrentMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(prev => prev + 1);
    } else {
      setCurrentMonth(prev => prev + 1);
    }
  };

  const handleDaySelect = (day: number) => {
    const formattedDate = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    onChange(formattedDate);
    setIsOpen(false);
  };

  const isDayDisabled = (day: number) => {
    if (!minDateStr) return false;
    const dateToCheck = new Date(currentYear, currentMonth, day);
    const [minY, minM, minD] = minDateStr.split('-').map(Number);
    const minDate = new Date(minY, minM - 1, minD);
    
    dateToCheck.setHours(0,0,0,0);
    minDate.setHours(0,0,0,0);
    
    return dateToCheck < minDate;
  };

  const isSelectedDay = (day: number) => {
    const [y, m, d] = value.split('-').map(Number);
    return currentYear === y && currentMonth === (m - 1) && day === d;
  };

  const formattedDisplay = useMemo(() => {
    return formatDateDisplay(value);
  }, [value]);

  return (
    <div className="relative w-full font-sans">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full bg-slate-950 text-white font-bold text-xs sm:text-sm px-2 py-2 rounded-xl border border-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition text-center flex items-center justify-between"
      >
        <span className="flex-1 truncate text-center font-bold tracking-tight">{formattedDisplay.label || 'Select Date'}</span>
        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-indigo-400 ml-1 flex-shrink-0"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/75">
          <div className="fixed inset-0" onClick={() => setIsOpen(false)} />
          
          <div className="relative w-full max-w-[270px] bg-slate-950 border border-slate-800 rounded-2xl p-4 shadow-2xl z-[160] animate-in fade-in zoom-in-95 duration-150 text-center">
            <div className="text-center mb-2.5">
              <h5 className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">{label}</h5>
            </div>

            <div className="flex justify-between items-center mb-3">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
              </button>
              
              <span className="text-xs font-extrabold text-white tracking-wide">
                {months[currentMonth]} {currentYear}
              </span>
              
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-1">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, idx) => (
                <span key={idx} className="text-[10px] font-extrabold text-slate-500 uppercase">
                  {day}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {days.map((day, idx) => {
                if (day === null) {
                  return <div key={idx} className="aspect-square" />;
                }
                
                const disabled = isDayDisabled(day);
                const selected = isSelectedDay(day);
                
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleDaySelect(day)}
                    className={`aspect-square w-full rounded-lg text-xs font-bold transition flex items-center justify-center ${
                      selected
                        ? 'bg-indigo-600 text-white font-extrabold shadow-md shadow-indigo-600/30'
                        : disabled
                        ? 'text-slate-700 cursor-not-allowed bg-transparent'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-full mt-3 py-2 bg-slate-900 hover:bg-slate-800 active:scale-95 transition text-slate-300 hover:text-white font-bold rounded-xl text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const DeviceIcon = React.memo<{ type: DeviceType; active: boolean; customIcon?: string }>(({ type, active, customIcon }) => {
  const color = active ? 'text-indigo-400' : 'text-slate-500';
  
  if (customIcon) {
      let svgHtml = customIcon;
      const colorClass = active ? 'text-indigo-400' : 'text-slate-500';
      // no endless spinning: it keeps old phones' GPUs redrawing 60 times a second
      const spinClass = '';
      
      svgHtml = svgHtml.replace(/\$\{color\}/g, colorClass);
      svgHtml = svgHtml.replace(/\$\{active \? 'animate-spin' : ''\}/g, spinClass);
      
      svgHtml = svgHtml.replace(/className=\{`([^`]+)`\}/g, 'class="$1"');
      svgHtml = svgHtml.replace(/className="([^"]+)"/g, 'class="$1"');

      return (
          <div dangerouslySetInnerHTML={{ __html: svgHtml }} />
      );
  }

  switch (type) {
    case DeviceType.LIGHT:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A5 5 0 0 0 8 8c0 1.3.5 2.6 1.5 3.5.8.8 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>;
    case DeviceType.FAN:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v4"/><path d="m16.2 4.2-2.8 2.8"/><path d="M22 12h-4"/><path d="m19.8 16.2-2.8-2.8"/><path d="M12 22v-4"/><path d="m7.8 19.8 2.8-2.8"/><path d="M2 12h4"/><path d="m4.2 7.8 2.8 2.8"/><circle cx="12" cy="12" r="3"/></svg>;
    case DeviceType.TV:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="15" x="2" y="3" rx="2"/><path d="M7 21h10"/><path d="M12 18v3"/></svg>;
    case DeviceType.AC:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10h18"/><path d="M3 14h18"/><path d="M7 10v4"/><path d="M17 10v4"/><path d="M3 6h18a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></svg>;
    case DeviceType.HEATER:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/><path d="M12 11h2"/></svg>;
    case DeviceType.WATER_PUMP:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>;
    case DeviceType.PLUG_POINT:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>;
    case DeviceType.OTHER:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="12" cy="12" r="3"/></svg>;
    default:
      return <svg className={`w-6 h-6 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 20h20"/><path d="M7 3h10"/><path d="M12 3v17"/></svg>;
  }
});

export const DeviceControl = React.memo<DeviceControlProps>(({ device, onToggle, onSetTimer, onUpdate }) => {
  const { state, deleteTimer, startGeyserTimer, setPortTimer } = useHome();
  const [showTimer, setShowTimer] = useState(false);
  const [showEdit, setShowEdit] = useState(false);

  const [editName, setEditName] = useState(device.name);
  const [editType, setEditType] = useState(device.type);

  // Advanced Timer States (Prefilled or Custom defaults)
  const [repeatDays, setRepeatDays] = useState<string[]>(['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']);
  const [onTimeValue, setOnTimeValue] = useState(getCurrentTimeStr());
  const [offTimeValue, setOffTimeValue] = useState(getFutureTimeStr(1));
  const [fromDateValue, setFromDateValue] = useState(getTodayStr());
  const [endDateValue, setEndDateValue] = useState(getFutureDateStr(10));
  const [repeatWeeklyValue, setRepeatWeeklyValue] = useState(true);

  // Sync Form when Timer Modal is toggled or updated
  useEffect(() => {
    if (showTimer) {
      setRepeatDays(device.timer?.repeatOn || ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']);
      setOnTimeValue(device.timer?.onTime || getCurrentTimeStr());
      setOffTimeValue(device.timer?.offTime || getFutureTimeStr(1));
      setFromDateValue(device.timer?.fromDate || getTodayStr());
      setEndDateValue(device.timer?.endDate || getFutureDateStr(10));
      setRepeatWeeklyValue(device.timer?.repeatWeekly !== undefined ? device.timer.repeatWeekly : true);
      const saved = device.timer?.durationMin;
      if (saved && GEYSER_PRESETS.includes(saved)) { setGeyserCustom(false); setGeyserMinutes(saved); }
      else if (saved) { setGeyserCustom(true); setGeyserCustomText(String(saved)); }
    }
  }, [showTimer, device.timer]);

  // Sync edit names
  useEffect(() => {
    setEditName(device.name);
    setEditType(device.type);
  }, [device]);

  // Look up dynamic icon
  const customIcon = useMemo(() => {
      if (!state.deviceIcons) return undefined;
      const typeKey = Object.keys(state.deviceIcons).find(k => 
        k.toLowerCase() === device.type.toLowerCase() || 
        k.toLowerCase() === device.type.replace('_', ' ').toLowerCase() ||
        k === normalizeKey(device.type)
      );
      return typeKey ? state.deviceIcons[typeKey] : undefined;
  }, [state.deviceIcons, device.type]);

  const [savingTimer, setSavingTimer] = useState(false);

  // The schedule screen is a full page: the phone's Back button closes it instead of leaving the room
  const openTimer = () => {
    window.history.pushState({ domusSchedule: device.id }, '');
    setShowTimer(true);
  };
  const closeTimer = () => {
    if (window.history.state?.domusSchedule === device.id) window.history.back();
    else setShowTimer(false);
  };
  useEffect(() => {
    if (!showTimer) return;
    const onPop = () => setShowTimer(false);
    window.addEventListener('popstate', onPop);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prevOverflow;
    };
  }, [showTimer]);

  const handleSaveTimerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveTimer || savingTimer) return;
    setSavingTimer(true);

    const onTimeFormatted = constructDateTimeString(fromDateValue, onTimeValue);

    // Build the expanded timer object matching types
    // Geyser: OFF time = ON time + the chosen minutes
    const timerDetails = {
      onTime: onTimeValue,
      offTime: isSpecial ? addMinutesHHmm(onTimeValue, geyserChosen) : offTimeValue,
      ...(isSpecial ? { durationMin: geyserChosen } : {}),
      fromDate: fromDateValue,
      endDate: endDateValue,
      repeatWeekly: repeatWeeklyValue,
      repeatOn: repeatDays,
      active: true
    };

    // Call actual single API with advanced timer structure (keeps the page open if it fails)
    try {
      await onSetTimer(device.id, timerDetails);
    } catch {
      setSavingTimer(false);
      return;
    }
    setSavingTimer(false);

    // Save metadata locally to persistent storage so it displays perfectly
    localStorage.setItem(`domus_adv_timer_${device.id}`, JSON.stringify(timerDetails));

    // Optimistically update inside state tree too
    onUpdate(device.id, {
      timer: {
        type: 'on',
        time: onTimeFormatted,
        ...timerDetails
      }
    });

    closeTimer();
  };

  const clearTimer = async () => {
    try {
      await deleteTimer(device.id, device.timer);
    } catch (err) {
      console.error("Failed to delete timer", err);
    }
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdate(device.id, { name: editName, type: editType });
    setShowEdit(false);
  };

  // Human friendly calculations
  const parsedFrom = formatDateDisplay(fromDateValue);
  const computedDays = calculateDaysDiff(fromDateValue, endDateValue);

  const daysList = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const toggleDaySelection = (day: string) => {
    if (repeatDays.includes(day)) {
      setRepeatDays(repeatDays.filter(d => d !== day));
    } else {
      setRepeatDays([...repeatDays, day]);
    }
  };

  const isTimerConfigured = device.timer?.active && device.timer?.onTime && device.timer?.offTime;

  // Geyser ports (marked by the admin) use a minutes countdown instead of an ON/OFF schedule
  const isSpecial = device.kind === 'geyser' || device.kind === 'pump';
  const kindLabel = device.kind === 'geyser' ? 'Geyser' : 'Water pump';
  const [geyserMinutes, setGeyserMinutes] = useState<number>(15);
  const [geyserCustom, setGeyserCustom] = useState(false);
  const [geyserCustomText, setGeyserCustomText] = useState('15');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const geyserRunning = isSpecial && device.isOn && !!device.geyserEndsAt && device.geyserEndsAt > nowMs;
  useEffect(() => {
    if (!isSpecial || !device.geyserEndsAt || !device.isOn) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isSpecial, device.geyserEndsAt, device.isOn]);

  // Timer page (geyser / pump): run time in seconds, presets in minutes or custom MIN:SEC up to 30:00
  const [showAuto, setShowAuto] = useState(false);
  const [autoPreset, setAutoPreset] = useState(15);
  const [autoCustom, setAutoCustom] = useState(false);
  const [autoMin, setAutoMin] = useState('15');
  const [autoSec, setAutoSec] = useState('00');
  const [savingAuto, setSavingAuto] = useState(false);
  const autoChosenSec = autoCustom ? (Number(autoMin) || 0) * 60 + (Number(autoSec) || 0) : autoPreset * 60;
  const autoValid =
    Number.isInteger(autoChosenSec) && autoChosenSec >= 10 && autoChosenSec <= 1800 &&
    (!autoCustom || (Number(autoSec) >= 0 && Number(autoSec) <= 59 && Number(autoMin) >= 0));
  const openAuto = () => {
    const cur = device.autoOffSec ?? AUTO_OFF_DEFAULT_SEC;
    if (cur % 60 === 0 && AUTO_PRESETS.includes(cur / 60)) {
      setAutoCustom(false);
      setAutoPreset(cur / 60);
    } else {
      setAutoCustom(true);
    }
    setAutoMin(String(Math.floor(cur / 60)));
    setAutoSec(String(cur % 60).padStart(2, '0'));
    window.history.pushState({ domusAuto: device.id }, '');
    setShowAuto(true);
  };
  const closeAuto = () => {
    if (window.history.state?.domusAuto === device.id) window.history.back();
    else setShowAuto(false);
  };
  useEffect(() => {
    if (!showAuto) return;
    const onPop = () => setShowAuto(false);
    window.addEventListener('popstate', onPop);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prev;
    };
  }, [showAuto]);
  const saveAuto = async () => {
    if (!autoValid || savingAuto) return;
    setSavingAuto(true);
    try {
      await setPortTimer(device.id, autoChosenSec);
      setSavingAuto(false);
      closeAuto();
    } catch {
      setSavingAuto(false); // toast already shown; keep the page open
    }
  };
  const geyserMinsLeft = geyserRunning ? Math.max(1, Math.ceil((device.geyserEndsAt! - nowMs) / 60000)) : 0;
  const geyserLeftLabel = geyserRunning ? `OFF in ${mmss(Math.ceil((device.geyserEndsAt! - nowMs) / 1000))}` : `OFF in ${geyserMinsLeft} min`;
  const customMins = Number(geyserCustomText);
  const geyserChosen = geyserCustom ? customMins : geyserMinutes;
  const geyserChosenValid = Number.isInteger(geyserChosen) && geyserChosen >= 1 && geyserChosen <= GEYSER_MAX_MINUTES;

  const runGeyser = async (minutes: number) => {
    if (savingTimer) return;
    setSavingTimer(true);
    try {
      await startGeyserTimer(device.id, minutes);
      setSavingTimer(false);
      closeTimer();
    } catch {
      setSavingTimer(false); // toast already shown; keep the page open
    }
  };
  const canSaveTimer =
    !!onTimeValue &&
    (isSpecial ? geyserChosenValid : !!offTimeValue && onTimeValue !== offTimeValue) &&
    !!fromDateValue && !!endDateValue && endDateValue >= fromDateValue &&
    (!repeatWeeklyValue || repeatDays.length > 0);
  const isOffline = device.deviceStatus ? String(device.deviceStatus).toLowerCase() === 'offline' : false;

  return (
    <div className={`p-3 sm:p-4 rounded-3xl border flex flex-col gap-2 sm:gap-3 relative h-full min-w-0 [contain:paint] ${
  device.isOn
    ? 'bg-[#202453] border-[#4145a2]'
    : isOffline
    ? 'bg-[#1b2434] border-[#2a3446]'
    : 'bg-slate-800 border-slate-700'
}`}>
      <div className="flex justify-between items-center gap-1">
        <div className={`p-2 sm:p-3 rounded-2xl flex-shrink-0 ${device.isOn ? 'bg-indigo-500' : 'bg-slate-700'}`}>
          <div className="scale-90 sm:scale-100">
            <DeviceIcon type={device.type} active={device.isOn} customIcon={customIcon} />
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-shrink-0">
          <button 
            disabled={isOffline}
            onClick={() => setShowEdit(true)}
            className={`p-1 text-slate-500 hover:text-slate-300 transition-colors flex-shrink-0 ${isOffline ? 'opacity-40 cursor-not-allowed' : ''}`}
            title={isOffline ? "Edit Device (Disabled - Offline)" : "Edit Device"}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="sm:w-4 sm:h-4"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
          </button>
          
          {/* Custom iOS Toggle Switch */}
          {/* <button 
            disabled={isOffline}
            onClick={() => onToggle(device.id)}
            className={`w-10 sm:w-12 h-5 sm:h-6 rounded-full relative transition-colors duration-200 flex-shrink-0 ${device.isOn ? 'bg-indigo-500' : 'bg-slate-600'} ${isOffline ? 'opacity-40 cursor-not-allowed bg-slate-700' : ''}`}
          >
            <div className={`absolute top-0.5 sm:top-1 w-4 sm:w-4 h-4 sm:h-4 bg-white rounded-full transition-transform duration-200 ${device.isOn ? 'translate-x-5 sm:translate-x-6' : 'translate-x-0'} left-0.5 sm:left-1`} />
          </button> */}
          <button
            disabled={isOffline}
            onClick={() => onToggle(device.id)}
            role="switch"
            aria-checked={device.isOn}
            aria-label={`${device.name} power`}
            className={`w-10 sm:w-12 h-5 sm:h-6 rounded-full relative flex-shrink-0 ${
              isOffline ? 'bg-slate-700 opacity-40 cursor-not-allowed' : device.isOn ? 'bg-indigo-500' : 'bg-slate-600'
            }`}
          >
            <div className={`absolute top-0.5 sm:top-1 left-0.5 sm:left-1 w-4 h-4 bg-white rounded-full transition-transform duration-150 ${
              device.isOn ? 'translate-x-5 sm:translate-x-6' : 'translate-x-0'
            }`} />
          </button>
        </div>
      </div>
      
      <div className="mt-2 min-w-0">
        <h3 className="font-semibold text-slate-100 truncate text-base">{device.name}</h3>
        <p className="text-xs text-slate-400 capitalize">{isSpecial ? kindLabel : device.type.replace('_', ' ')}</p>
      </div>

      <div className="mt-auto pt-2 border-t border-slate-700/50 min-w-0">
        {isSpecial ? (
          <div className="grid gap-1.5">
            {/* Scheduler: days / ON time / dates page */}
            <button
              type="button"
              disabled={isOffline}
              onClick={openTimer}
              className={`w-full py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-between gap-1 active:scale-95 transition border ${
                isTimerConfigured ? 'border-[#3b3f8f] bg-[#1f2350] text-indigo-300' : 'border-slate-700 bg-slate-900/50 text-indigo-400'
              } ${isOffline ? 'opacity-55 cursor-not-allowed' : ''}`}
            >
              <span>Scheduler</span>
              <span className={`truncate ${isTimerConfigured ? 'text-indigo-200' : 'text-slate-400 font-semibold'}`}>
                {isTimerConfigured ? format12HourStr(device.timer?.onTime) : 'Set'}
              </span>
            </button>
            {/* Timer: run time each time it is switched ON; counts down while ON */}
            <button
              type="button"
              disabled={isOffline}
              onClick={openAuto}
              className={`w-full py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-between gap-1 active:scale-95 transition border ${
                geyserRunning ? 'border-indigo-500 bg-indigo-900 text-white' : 'border-slate-700 bg-slate-900/50 text-indigo-400'
              } ${isOffline ? 'opacity-55 cursor-not-allowed' : ''}`}
            >
              <span>Timer</span>
              <span className={`tabular-nums ${geyserRunning ? 'text-white' : 'text-slate-400 font-semibold'}`}>
                {geyserRunning ? mmss(Math.ceil((device.geyserEndsAt! - nowMs) / 1000)) : mmss(device.autoOffSec ?? AUTO_OFF_DEFAULT_SEC)}
              </span>
            </button>
          </div>
        ) : geyserRunning ? (
            <div
              onClick={isOffline ? undefined : openTimer}
              className={`w-full py-2 px-3 border border-orange-500/40 bg-orange-500/10 rounded-xl text-[11px] sm:text-xs font-bold text-orange-200 flex items-center justify-between cursor-pointer select-none ${isOffline ? 'opacity-55 cursor-not-allowed' : ''}`}
            >
              <span className="truncate pr-1">{geyserLeftLabel}</span>
              <button
                disabled={isOffline || savingTimer}
                onClick={(e) => { e.stopPropagation(); runGeyser(0); }}
                className="text-orange-300/80 hover:text-red-400 p-0.5 rounded"
                title="Turn OFF now"
                aria-label="Turn geyser OFF now"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
        ) : isTimerConfigured ? (
          <div className="relative group w-full">
            <div 
              onClick={isOffline ? undefined : openTimer}
             className={`w-full text-center py-2 px-3 border border-[#3b3f8f] bg-[#1f2350] active:scale-95 transition-transform duration-100 rounded-xl text-[11px] sm:text-xs font-bold text-indigo-300 tracking-wide flex items-center justify-between cursor-pointer select-none ${isOffline ? 'opacity-55 cursor-not-allowed' : ''}`} >
              <span className="truncate pr-1">
                {format12HourStr(device.timer?.onTime)} - {device.timer?.durationMin ? `${device.timer.durationMin} min` : format12HourStr(device.timer?.offTime)}
              </span>
              <button
                disabled={isOffline}
                onClick={(e) => {
                  e.stopPropagation();
                  clearTimer();
                }}
                className={`text-indigo-400/80 hover:text-red-400 transition-colors p-0.5 rounded ${isOffline ? 'cursor-not-allowed opacity-50' : ''}`}
                title="Remove Timer"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
          </div>
        ) : (
          <button 
            disabled={isOffline}
            onClick={openTimer}
            className={`w-full text-center py-2 px-3 border border-slate-700 bg-slate-900/50 hover:bg-slate-900 transition-colors duration-200 hover:border-slate-600 rounded-xl text-[11px] sm:text-xs font-bold text-indigo-400 uppercase tracking-widest active:scale-95 ${isOffline ? 'opacity-55 cursor-not-allowed hover:bg-slate-900/50 hover:border-slate-700' : ''}`}
          >
            SET Timer
          </button>
        )}
      </div>

      {/* Schedule screen: a full page in the same frame and style as the home page */}
      {/* Rendered into <body>: the card's [contain:paint] would otherwise trap a fixed overlay inside the card */}
      {showTimer && createPortal(
        <div role="dialog" aria-modal="true" aria-label={`${device.name} timer`} className="fixed inset-0 z-[100] bg-slate-950">
          <MobileContainer>
            <Header
              title={device.name}
              subtitle={isSpecial ? `${kindLabel} - Timer Setting` : `${device.type.replace('_', ' ')} - Timer Setting`}
              onBack={closeTimer}
              userName={state.userName}
            />
            <form onSubmit={handleSaveTimerSubmit} className="flex-1 flex flex-col min-h-0">
              <main className="flex-1 overflow-y-auto px-6 pb-6 space-y-6">

                {/* Geyser running now */}
                {geyserRunning && (
                  <div className="rounded-3xl border border-orange-500/30 bg-orange-500/10 p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-orange-200">{kindLabel} is ON</div>
                      <div className="text-xl font-extrabold text-white">{geyserLeftLabel}</div>
                    </div>
                    <button
                      type="button"
                      disabled={savingTimer}
                      onClick={() => runGeyser(0)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-red-300 hover:bg-slate-700 disabled:opacity-50"
                    >
                      Turn OFF now
                    </button>
                  </div>
                )}

                {/* 1. Repeat ON days */}
                <section className="space-y-2">
                  <h2 className="text-sm font-bold text-slate-300">Repeat ON</h2>
                  <div className="grid grid-cols-7 gap-1.5">
                    {daysList.map((day) => {
                      const isSelected = repeatDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={isSelected}
                          disabled={!repeatWeeklyValue}
                          onClick={() => toggleDaySelection(day)}
                          className={`h-10 rounded-full text-xs font-bold transition flex items-center justify-center select-none disabled:opacity-40 ${
                            isSelected
                              ? 'bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white shadow-md shadow-indigo-500/30'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                  {repeatWeeklyValue && repeatDays.length === 0 && (
                    <p className="text-xs text-amber-400">Pick at least one day.</p>
                  )}
                </section>

                {/* 2. ON/OFF time (geyser: ON time + how long it runs) */}
                <section className="space-y-2">
                  <h2 className="text-sm font-bold text-slate-300">{isSpecial ? 'ON Time and Duration' : 'ON/OFF Time'}</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-3 flex flex-col gap-2 justify-between min-h-[110px] min-w-0">
                      <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 text-center block">Turn ON</span>
                      <CustomTimePicker value={onTimeValue} onChange={setOnTimeValue} label="Turn ON Time" />
                      <span className="text-xs text-slate-400 text-center font-semibold block truncate">{format12HourStr(onTimeValue)}</span>
                    </div>
                    {isSpecial ? (
                      <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-3 flex flex-col gap-2 justify-between min-h-[110px] min-w-0">
                        <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 text-center block">Turn OFF</span>
                        <span className="text-2xl font-extrabold text-white text-center">{geyserChosenValid ? `${geyserChosen} min` : '--'}</span>
                        <span className="text-xs text-slate-400 text-center font-semibold block truncate">
                          {geyserChosenValid ? `at ${format12HourStr(addMinutesHHmm(onTimeValue, geyserChosen))}` : 'pick minutes below'}
                        </span>
                      </div>
                    ) : (
                      <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-3 flex flex-col gap-2 justify-between min-h-[110px] min-w-0">
                        <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 text-center block">Turn OFF</span>
                        <CustomTimePicker value={offTimeValue} onChange={setOffTimeValue} label="Turn OFF Time" />
                        <span className="text-xs text-slate-400 text-center font-semibold block truncate">{format12HourStr(offTimeValue)}</span>
                      </div>
                    )}
                  </div>
                  {isSpecial && (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        {GEYSER_PRESETS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={!geyserCustom && geyserMinutes === m}
                            onClick={() => { setGeyserCustom(false); setGeyserMinutes(m); }}
                            className={`h-12 rounded-2xl text-base font-extrabold transition ${
                              !geyserCustom && geyserMinutes === m
                                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30'
                                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                            }`}
                          >
                            {m}<span className="text-xs font-semibold ml-0.5">m</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          aria-pressed={geyserCustom}
                          onClick={() => setGeyserCustom(true)}
                          className={`col-span-3 h-12 rounded-2xl text-sm font-extrabold transition ${
                            geyserCustom ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {geyserCustom && (
                        <label className="flex items-center gap-3 bg-slate-800/50 border border-slate-700/50 rounded-2xl p-3">
                          <span className="text-sm text-slate-300">Minutes (1 to {GEYSER_MAX_MINUTES})</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={GEYSER_MAX_MINUTES}
                            value={geyserCustomText}
                            onChange={(e) => setGeyserCustomText(e.target.value)}
                            className="ml-auto w-24 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-base text-white text-center focus:ring-2 focus:ring-indigo-500 outline-none"
                          />
                        </label>
                      )}
                      {geyserCustom && !geyserChosenValid && (
                        <p className="text-xs text-amber-400">Enter a whole number from 1 to {GEYSER_MAX_MINUTES}.</p>
                      )}
                    </>
                  )}
                  {!isSpecial && onTimeValue === offTimeValue && (
                    <p className="text-xs text-amber-400">ON and OFF time can't be the same.</p>
                  )}
                </section>

                {/* 3. Active date range */}
                <section className="space-y-2">
                  <h2 className="text-sm font-bold text-slate-300">Active Date Range</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-3 flex flex-col gap-2 justify-between min-h-[110px] min-w-0">
                      <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 text-center block">From Date</span>
                      <CustomDatePicker value={fromDateValue} minDateStr={getTodayStr()} onChange={setFromDateValue} label="From Date" />
                      <span className="text-xs text-slate-400 text-center font-semibold block truncate">{parsedFrom.label} ({parsedFrom.dayName})</span>
                    </div>
                    <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-3 flex flex-col gap-2 justify-between min-h-[110px] min-w-0">
                      <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 text-center block">End Date</span>
                      <CustomDatePicker value={endDateValue} minDateStr={fromDateValue} onChange={setEndDateValue} label="End Date" />
                      <span className="text-xs text-indigo-400 text-center font-bold block truncate">{computedDays}</span>
                    </div>
                  </div>
                </section>

                {/* 4. Repeat weekly */}
                <section className="flex items-center justify-between py-3 border-t border-b border-slate-800">
                  <div>
                    <h2 className="text-sm font-bold text-slate-300">Repeat Weekly</h2>
                    {!repeatWeeklyValue && <p className="text-xs text-slate-500">Off: runs every day between the dates.</p>}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={repeatWeeklyValue}
                    aria-label="Repeat weekly"
                    onClick={() => setRepeatWeeklyValue(!repeatWeeklyValue)}
                    className={`w-11 h-6 rounded-full relative transition-colors duration-300 flex-shrink-0 ${repeatWeeklyValue ? 'bg-indigo-600' : 'bg-slate-700'}`}
                  >
                    <div className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform duration-300 ${repeatWeeklyValue ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </section>

                {/* Geyser: run once right now, without saving a schedule */}
                {isSpecial && !geyserRunning && (
                  <button
                    type="button"
                    disabled={!geyserChosenValid || savingTimer}
                    onClick={() => runGeyser(geyserChosen)}
                    className="w-full py-3 rounded-2xl border border-orange-500/40 bg-orange-500/10 text-orange-200 font-bold text-sm hover:bg-orange-500/20 disabled:opacity-50"
                  >
                    {geyserChosenValid ? `Turn ON now for ${geyserChosen} min` : 'Turn ON now'}
                  </button>
                )}

                {/* Remove an existing schedule */}
                {isTimerConfigured && (
                  <button
                    type="button"
                    onClick={async () => { await clearTimer(); closeTimer(); }}
                    className="text-sm font-semibold text-red-400 hover:text-red-300 py-1"
                  >
                    Remove schedule
                  </button>
                )}
              </main>

              {/* Save & Cancel, pinned to the bottom */}
              <div className="shrink-0 px-6 py-4 border-t border-slate-800 flex gap-3">
                <button
                  type="button"
                  onClick={closeTimer}
                  className="flex-1 py-3 text-slate-400 hover:text-slate-200 font-semibold rounded-xl text-sm border border-slate-800 hover:border-slate-700 bg-slate-900/50 active:scale-95 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSaveTimer || savingTimer}
                  className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-2xl font-extrabold tracking-wide text-sm shadow-lg shadow-indigo-600/30 active:scale-95 transition"
                >
                  {savingTimer ? 'Saving…' : 'Save Timer'}
                </button>
              </div>
            </form>
          </MobileContainer>
        </div>,
        document.body
      )}

      {/* Geyser / pump Timer page: how long the port stays ON each time it is switched ON */}
      {showAuto && createPortal(
        <div role="dialog" aria-modal="true" aria-label={`${device.name} timer`} className="fixed inset-0 z-[100] bg-slate-950">
          <MobileContainer>
            <Header title={device.name} subtitle={`${kindLabel} - Timer`} onBack={closeAuto} userName={state.userName} />
            <main className="flex-1 overflow-y-auto px-6 pb-6 space-y-6">
              <div className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <div className="text-5xl font-extrabold tabular-nums text-white">{autoValid ? mmss(autoChosenSec) : '--:--'}</div>
                <div className="text-xs text-slate-400 mt-1">Turns OFF this long after it is switched ON</div>
              </div>

              <section className="space-y-2">
                <h2 className="text-sm font-bold text-slate-300">Auto OFF after</h2>
                <div className="grid grid-cols-3 gap-2">
                  {AUTO_PRESETS.map((m) => {
                    const on = !autoCustom && autoPreset === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={on}
                        onClick={() => { setAutoCustom(false); setAutoPreset(m); }}
                        className={`h-12 rounded-2xl text-base font-extrabold transition ${
                          on ? 'bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {m}<span className="text-xs font-semibold ml-0.5">min</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={autoCustom}
                    onClick={() => setAutoCustom(true)}
                    className={`col-span-3 h-12 rounded-2xl text-base font-extrabold transition ${
                      autoCustom ? 'bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    Custom
                  </button>
                </div>
              </section>

              {autoCustom && (
                <section className="space-y-2">
                  <h2 className="text-sm font-bold text-slate-300">Custom time</h2>
                  <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center rounded-3xl border border-slate-700/50 bg-slate-800/50 p-3">
                    <label className="text-[11px] font-bold text-slate-400 text-center">
                      MIN
                      <input
                        type="number" inputMode="numeric" min={0} max={30}
                        value={autoMin} onChange={(e) => setAutoMin(e.target.value)}
                        className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-2xl font-extrabold text-white text-center focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </label>
                    <span className="text-2xl font-extrabold text-slate-600 pt-4">:</span>
                    <label className="text-[11px] font-bold text-slate-400 text-center">
                      SEC
                      <input
                        type="number" inputMode="numeric" min={0} max={59}
                        value={autoSec} onChange={(e) => setAutoSec(e.target.value)}
                        className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-2xl font-extrabold text-white text-center focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </label>
                  </div>
                  {!autoValid && <p className="text-xs text-amber-400">Choose between 00:10 and 30:00.</p>}
                </section>
              )}
            </main>
            <div className="shrink-0 px-6 py-4 border-t border-slate-800 flex gap-3">
              <button
                type="button"
                onClick={closeAuto}
                className="flex-1 py-3 text-slate-400 hover:text-slate-200 font-semibold rounded-xl text-sm border border-slate-800 hover:border-slate-700 bg-slate-900/50 active:scale-95 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!autoValid || savingAuto}
                onClick={saveAuto}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-2xl font-extrabold tracking-wide text-sm shadow-lg shadow-indigo-600/30 active:scale-95 transition"
              >
                {savingAuto ? 'Saving…' : 'Save Timer'}
              </button>
            </div>
          </MobileContainer>
        </div>,
        document.body
      )}

      {/* Edit Device Name Modal */}
      {showEdit && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-4 text-white">Edit Device</h4>
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 uppercase font-bold mb-1 block">Device Name</label>
                <input 
                  type="text" 
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>
              {device.kind ? (
                <div>
                  <label className="text-xs text-slate-400 uppercase font-bold mb-1 block">Device Type</label>
                  <div className="w-full flex items-center justify-between bg-slate-700/50 border border-dashed border-slate-600 text-slate-300 p-3 rounded-xl" aria-label="Device type, set by the admin">
                    {kindLabel}
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-slate-500"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
                  </div>
                </div>
              ) : (
              <div>
                <label className="text-xs text-slate-400 uppercase font-bold mb-1 block">Device Type</label>
                <select 
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as DeviceType)}
                  className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500 appearance-none"
                >
                  {state.supportedTypes ? (
                     state.supportedTypes.filter(t => !ADMIN_ONLY_TYPES.includes(t.toLowerCase())).map(t => {
                        const val = t.toLowerCase().replace(' ', '_');
                        return <option key={t} value={val}>{t}</option>;
                     })
                  ) : (
                    Object.values(DeviceType).filter(type => !ADMIN_ONLY_TYPES.includes(type)).map(type => (
                      <option key={type} value={type} className="capitalize">{type.replace('_', ' ')}</option>
                    ))
                  )}
                </select>
              </div>
              )}
              <div className="flex gap-2 mt-4">
                <button 
                  type="button"
                  onClick={() => setShowEdit(false)}
                  className="flex-1 py-3 text-slate-400 font-medium"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="flex-1 py-3 bg-indigo-500 rounded-xl text-white font-bold"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
});
