import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Device, DeviceType } from '../../types';
import { useHome } from '../../context/HomeContext';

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
    }
  ) => void;
  onUpdate: (id: string, updates: Partial<Device>) => void;
}

// Helpers for Date & Time Conversion
const getTodayStr = () => {
  const d = new Date();
  return d.toISOString().split('T')[0];
};

const getFutureDateStr = (daysAhead: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().split('T')[0];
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
  const { state, deleteTimer } = useHome();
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

  const handleSaveTimerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const onTimeFormatted = constructDateTimeString(fromDateValue, onTimeValue);

    // Build the expanded timer object matching types
    const timerDetails = {
      onTime: onTimeValue,
      offTime: offTimeValue,
      fromDate: fromDateValue,
      endDate: endDateValue,
      repeatWeekly: repeatWeeklyValue,
      repeatOn: repeatDays,
      active: true
    };

    // Call actual single API with advanced timer structure
    await onSetTimer(device.id, timerDetails);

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

    setShowTimer(false);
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
        <p className="text-xs text-slate-400 capitalize">{device.type.replace('_', ' ')}</p>
      </div>

      <div className="mt-auto pt-2 border-t border-slate-700/50 min-w-0">
        {isTimerConfigured ? (
          <div className="relative group w-full">
            <div 
              onClick={isOffline ? undefined : () => setShowTimer(true)}
             className={`w-full text-center py-2 px-3 border border-[#3b3f8f] bg-[#1f2350] active:scale-95 transition-transform duration-100 rounded-xl text-[11px] sm:text-xs font-bold text-indigo-300 tracking-wide flex items-center justify-between cursor-pointer select-none ${isOffline ? 'opacity-55 cursor-not-allowed' : ''}`} >
              <span className="truncate pr-1">
                {format12HourStr(device.timer?.onTime)} - {format12HourStr(device.timer?.offTime)}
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
            onClick={() => setShowTimer(true)}
            className={`w-full text-center py-2 px-3 border border-slate-700 bg-slate-900/50 hover:bg-slate-900 transition-colors duration-200 hover:border-slate-600 rounded-xl text-[11px] sm:text-xs font-bold text-indigo-400 uppercase tracking-widest active:scale-95 ${isOffline ? 'opacity-55 cursor-not-allowed hover:bg-slate-900/50 hover:border-slate-700' : ''}`}
          >
            SET Timer
          </button>
        )}
      </div>

      {/* Advanced Timer Layout Matching Mockup */}
      {/* Rendered into <body>: the card's [contain:paint] would otherwise trap a fixed overlay inside the card */}
      {showTimer && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/70">
          <div className="bg-slate-900 border border-slate-700/60 text-white rounded-2xl w-full max-w-[290px] sm:max-w-md shadow-2xl p-4 sm:p-6 flex flex-col gap-4 sm:gap-5 overflow-y-auto max-h-[95vh] font-sans">
            
            {/* Header */}
            <div>
              <h4 className="text-lg sm:text-xl font-bold tracking-tight text-white">{device.name}</h4>
              <p className="text-[11px] sm:text-xs font-medium tracking-wide text-slate-400 capitalize">{device.type.replace('_', ' ')} - Timer Setting</p>
            </div>

            {/* Repeat ON Day Selectors */}
            <div className="space-y-1.5">
              <span className="text-[11px] sm:text-xs font-semibold tracking-wide text-slate-300">Repeat ON</span>
              <div className="flex justify-between gap-1 sm:gap-1.5 items-center">
                {daysList.map((day) => {
                  const isSelected = repeatDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDaySelection(day)}
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full text-[10px] sm:text-xs font-bold transition flex items-center justify-center select-none ${
                        isSelected 
                          ? 'bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white shadow-md shadow-indigo-500/30 font-extrabold scale-105' 
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleSaveTimerSubmit} className="flex flex-col gap-4 sm:gap-5">
              
              {/* ON/OFF Time */}
              <div className="space-y-1.5">
                <span className="text-[11px] sm:text-xs font-semibold tracking-wide text-slate-300">ON/OFF Time</span>
                <div className="flex gap-2.5">
                  
                  {/* Turn ON Input Card */}
                  <div className="flex-1 bg-slate-800/80 border border-slate-700/50 hover:border-slate-600 rounded-xl p-2.5 flex flex-col gap-1.5 transition justify-between min-h-[96px] min-w-0">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 text-center block">Turn ON</span>
                    <CustomTimePicker 
                      value={onTimeValue}
                      onChange={setOnTimeValue}
                      label="Turn ON Time"
                    />
                    <span className="text-[10.5px] text-slate-400 text-center font-semibold block truncate">{format12HourStr(onTimeValue)}</span>
                  </div>

                  {/* Turn OFF Input Card */}
                  <div className="flex-1 bg-slate-800/80 border border-slate-700/50 hover:border-slate-600 rounded-xl p-2.5 flex flex-col gap-1.5 transition justify-between min-h-[96px] min-w-0">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 text-center block">Turn OFF</span>
                    <CustomTimePicker 
                      value={offTimeValue}
                      onChange={setOffTimeValue}
                      label="Turn OFF Time"
                    />
                    <span className="text-[10.5px] text-slate-400 text-center font-semibold block truncate">{format12HourStr(offTimeValue)}</span>
                  </div>

                </div>
              </div>

              {/* Active Date Range */}
              <div className="space-y-1.5">
                <span className="text-[11px] sm:text-xs font-semibold tracking-wide text-slate-300">Active Date Range</span>
                <div className="flex gap-2.5">
                  
                  {/* From Date Input Card */}
                  <div className="flex-1 bg-slate-800/80 border border-slate-700/50 hover:border-slate-600 rounded-xl p-2.5 flex flex-col gap-1.5 transition justify-between min-h-[96px] min-w-0 font-sans">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 text-center block">From Date</span>
                    <CustomDatePicker 
                      value={fromDateValue}
                      minDateStr={getTodayStr()}
                      onChange={setFromDateValue}
                      label="From Date"
                    />
                    <span className="text-[10.5px] text-slate-400 text-center font-semibold block truncate">{parsedFrom.label} ({parsedFrom.dayName})</span>
                  </div>

                  {/* End Date Input Card */}
                  <div className="flex-1 bg-slate-800/80 border border-slate-700/50 hover:border-slate-600 rounded-xl p-2.5 flex flex-col gap-1.5 transition justify-between min-h-[96px] min-w-0 font-sans">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 text-center block">End Date</span>
                    <CustomDatePicker 
                      value={endDateValue}
                      minDateStr={fromDateValue}
                      onChange={setEndDateValue}
                      label="End Date"
                    />
                    <span className="text-[10.5px] text-indigo-400 text-center font-bold block truncate">{computedDays}</span>
                  </div>

                </div>
              </div>

              {/* Repeat Weekly IOS Toggle Switch */}
              <div className="flex items-center justify-between py-1.5 border-t border-b border-slate-800">
                <span className="text-[11px] sm:text-xs font-semibold tracking-wide text-slate-300">Repeat Weekly</span>
                <button 
                  type="button"
                  onClick={() => setRepeatWeeklyValue(!repeatWeeklyValue)}
                  className={`w-11 h-6 rounded-full relative transition-colors duration-300 flex-shrink-0 ${repeatWeeklyValue ? 'bg-indigo-600' : 'bg-slate-800'}`}
                >
                  <div className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform duration-300 ${repeatWeeklyValue ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>

              {/* Save & Cancel Actions */}
              <div className="flex gap-2.5 mt-2">
                <button 
                  type="button"
                  onClick={() => setShowTimer(false)}
                  className="flex-1 py-2.5 sm:py-3 text-slate-400 hover:text-slate-200 font-semibold hover:opacity-80 active:scale-95 transition text-center rounded-xl text-xs sm:text-sm border border-slate-800 hover:border-slate-700 bg-slate-900/50 hover:bg-slate-800/40"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="flex-1 py-2.5 sm:py-3 bg-indigo-600 hover:bg-indigo-500 text-white active:scale-95 transition rounded-xl sm:rounded-2xl font-extrabold tracking-wide text-center text-xs sm:text-sm shadow-lg shadow-indigo-600/30"
                >
                  Save Timer
                </button>
              </div>

            </form>
          </div>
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
              <div>
                <label className="text-xs text-slate-400 uppercase font-bold mb-1 block">Device Type</label>
                <select 
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as DeviceType)}
                  className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500 appearance-none"
                >
                  {state.supportedTypes ? (
                     state.supportedTypes.map(t => {
                        const val = t.toLowerCase().replace(' ', '_');
                        return <option key={t} value={val}>{t}</option>;
                     })
                  ) : (
                    Object.values(DeviceType).map(type => (
                      <option key={type} value={type} className="capitalize">{type.replace('_', ' ')}</option>
                    ))
                  )}
                </select>
              </div>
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
