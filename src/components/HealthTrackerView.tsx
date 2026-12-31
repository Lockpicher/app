import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Apple,
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  Dumbbell,
  Flame,
  HeartPulse,
  Plus,
  Scale,
  Target,
  Trash2,
  TrendingUp,
  Utensils,
  X
} from 'lucide-react';

type HealthTab = 'overview' | 'workout' | 'nutrition' | 'weight';
type DayNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

interface HealthProfile {
  currentWeight: number;
  targetWeight: number;
  height: number;
  calorieTarget: number;
  proteinTarget: number;
}

interface MealEntry {
  id: string;
  date: string;
  name: string;
  calories: number;
  protein: number;
}

interface WeightEntry {
  id: string;
  date: string;
  weight: number;
}

interface ExerciseEntry {
  id: string;
  day: DayNumber;
  name: string;
  sets: number;
  reps: string;
  rest: number;
  notes: string;
}

interface HealthData {
  profile: HealthProfile;
  meals: MealEntry[];
  weights: WeightEntry[];
  exercises: ExerciseEntry[];
}

const STORAGE_KEY = 'konnect-health-tracker-v1';
const DAYS: Array<{ id: DayNumber; short: string; name: string }> = [
  { id: 1, short: 'Lun', name: 'Lunes' },
  { id: 2, short: 'Mar', name: 'Martes' },
  { id: 3, short: 'Mi�', name: 'Mi�rcoles' },
  { id: 4, short: 'Jue', name: 'Jueves' },
  { id: 5, short: 'Vie', name: 'Viernes' },
  { id: 6, short: 'S�b', name: 'S�bado' },
  { id: 7, short: 'Dom', name: 'Domingo' }
];

const todayKey = () => new Date().toISOString().slice(0, 10);
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const DEFAULT_DATA: HealthData = {
  profile: { currentWeight: 57, targetWeight: 62, height: 164, calorieTarget: 2500, proteinTarget: 110 },
  meals: [],
  weights: [],
  exercises: []
};

const formatNumber = (value: number) => new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(value);

const defaultRoutine = (): ExerciseEntry[] => [
  ['Press banca', 3, '8-12', 120, 'Deja 1-2 repeticiones en reserva'],
  ['Remo con barra', 3, '8-12', 120, 'Espalda neutra y movimiento controlado'],
  ['Sentadilla', 3, '8-10', 150, 'Empieza ligero y prioriza t�cnica'],
  ['Peso muerto rumano', 3, '8-12', 120, 'Estira isquiotibiales sin redondear espalda'],
  ['Press militar', 3, '8-12', 90, 'No arquees la zona lumbar'],
  ['Jal�n al pecho', 3, '10-12', 90, 'Pausa un segundo abajo'],
  ['Prensa de piernas', 3, '10-15', 120, 'Recorrido c�modo y estable'],
  ['Elevaci�n de talones', 4, '12-20', 60, 'Controla la bajada']
].map(([name, sets, reps, rest, notes], index) => ({
  id: newId(), day: ([1, 1, 2, 2, 4, 4, 5, 5][index] || 1) as DayNumber,
  name: String(name), sets: Number(sets), reps: String(reps), rest: Number(rest), notes: String(notes)
}));

export const HealthTrackerView: React.FC = () => {
  const [data, setData] = useState<HealthData>(DEFAULT_DATA);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<HealthTab>('overview');
  const [selectedDay, setSelectedDay] = useState<DayNumber>(1);
  const [showExerciseForm, setShowExerciseForm] = useState(false);
  const [mealForm, setMealForm] = useState({ name: '', calories: '', protein: '' });
  const [weightForm, setWeightForm] = useState({ date: todayKey(), weight: '' });
  const [exerciseForm, setExerciseForm] = useState({ name: '', sets: '3', reps: '8-12', rest: '90', notes: '' });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setData({ ...DEFAULT_DATA, ...JSON.parse(raw), profile: { ...DEFAULT_DATA.profile, ...(JSON.parse(raw).profile || {}) } });
    } catch { /* ignore malformed local data */ }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data, hydrated]);

  const updateProfile = (field: keyof HealthProfile, value: string) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric < 0) return;
    setData(previous => ({ ...previous, profile: { ...previous.profile, [field]: numeric } }));
  };

  const todayMeals = useMemo(() => data.meals.filter(meal => meal.date === todayKey()), [data.meals]);
  const caloriesToday = todayMeals.reduce((sum, meal) => sum + meal.calories, 0);
  const proteinToday = todayMeals.reduce((sum, meal) => sum + meal.protein, 0);
  const recentWeights = useMemo(() => [...data.weights].sort((a, b) => b.date.localeCompare(a.date)), [data.weights]);
  const latestWeight = recentWeights[0]?.weight || data.profile.currentWeight;
  const startingWeight = recentWeights[recentWeights.length - 1]?.weight || data.profile.currentWeight;
  const weightDelta = latestWeight - startingWeight;
  const weightProgress = data.profile.targetWeight > startingWeight
    ? Math.max(0, Math.min(100, ((latestWeight - startingWeight) / (data.profile.targetWeight - startingWeight)) * 100))
    : 0;
  const bmi = data.profile.height > 0 ? latestWeight / ((data.profile.height / 100) ** 2) : 0;
  const calorieProgress = Math.min(100, Math.round((caloriesToday / Math.max(1, data.profile.calorieTarget)) * 100));
  const proteinProgress = Math.min(100, Math.round((proteinToday / Math.max(1, data.profile.proteinTarget)) * 100));
  const dayExercises = data.exercises.filter(exercise => exercise.day === selectedDay);

  const addMeal = (event: React.FormEvent) => {
    event.preventDefault();
    if (!mealForm.name.trim() || !Number(mealForm.calories)) return;
    setData(previous => ({ ...previous, meals: [{ id: newId(), date: todayKey(), name: mealForm.name.trim(), calories: Number(mealForm.calories), protein: Number(mealForm.protein) || 0 }, ...previous.meals] }));
    setMealForm({ name: '', calories: '', protein: '' });
  };

  const addWeight = (event: React.FormEvent) => {
    event.preventDefault();
    if (!Number(weightForm.weight)) return;
    const entry = { id: newId(), date: weightForm.date || todayKey(), weight: Number(weightForm.weight) };
    setData(previous => ({ ...previous, profile: { ...previous.profile, currentWeight: entry.weight }, weights: [entry, ...previous.weights.filter(item => item.date !== entry.date)] }));
    setWeightForm({ date: todayKey(), weight: '' });
  };

  const addExercise = (event: React.FormEvent) => {
    event.preventDefault();
    if (!exerciseForm.name.trim()) return;
    setData(previous => ({ ...previous, exercises: [...previous.exercises, { id: newId(), day: selectedDay, name: exerciseForm.name.trim(), sets: Number(exerciseForm.sets) || 3, reps: exerciseForm.reps || '8-12', rest: Number(exerciseForm.rest) || 90, notes: exerciseForm.notes.trim() }] }));
    setExerciseForm({ name: '', sets: '3', reps: '8-12', rest: '90', notes: '' });
    setShowExerciseForm(false);
  };

  const seedWorkout = () => setData(previous => ({ ...previous, exercises: previous.exercises.length ? previous.exercises : defaultRoutine() }));
  const removeItem = (collection: 'meals' | 'weights' | 'exercises', id: string) => setData(previous => ({ ...previous, [collection]: previous[collection].filter((item: any) => item.id !== id) } as HealthData));

  const tabs: Array<{ id: HealthTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'overview', label: 'Resumen', icon: BarChart3 },
    { id: 'workout', label: 'Entrenamiento', icon: Dumbbell },
    { id: 'nutrition', label: 'Alimentaci�n', icon: Apple },
    { id: 'weight', label: 'Peso', icon: Scale }
  ];

  return (
    <section className="rounded-2xl border border-emerald-500/20 bg-[#121820] shadow-xl overflow-hidden">
      <div className="p-4 sm:p-6 border-b border-white/10 bg-gradient-to-r from-emerald-950/40 via-[#121820] to-blue-950/30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider"><HeartPulse className="w-4 h-4" /> Progreso personal</div>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold text-white">Subir de peso con estructura</h2>
            <p className="text-xs text-gray-400 mt-1 max-w-2xl">Planifica tus sesiones, registra lo que comes y comprueba si tu peso avanza. Las cifras son estimaciones para orientarte, no sustituyen asesor�a m�dica.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 min-w-[230px]">
            <label className="rounded-xl bg-black/20 border border-white/10 p-2"><span className="block text-[10px] text-gray-400">Peso actual (kg)</span><input type="number" step="0.1" value={data.profile.currentWeight} onChange={event => updateProfile('currentWeight', event.target.value)} className="w-full bg-transparent text-lg font-bold text-white outline-none" /></label>
            <label className="rounded-xl bg-black/20 border border-white/10 p-2"><span className="block text-[10px] text-gray-400">Objetivo (kg)</span><input type="number" step="0.1" value={data.profile.targetWeight} onChange={event => updateProfile('targetWeight', event.target.value)} className="w-full bg-transparent text-lg font-bold text-emerald-300 outline-none" /></label>
          </div>
        </div>
        <div className="mt-5 flex gap-1 overflow-x-auto pb-0.5">
          {tabs.map(item => { const Icon = item.icon; return <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`flex items-center gap-1.5 whitespace-nowrap px-3 py-2 rounded-lg text-xs font-semibold transition ${tab === item.id ? 'bg-emerald-500 text-[#07130f]' : 'text-gray-400 hover:bg-white/10 hover:text-white'}`}><Icon className="w-3.5 h-3.5" />{item.label}</button>; })}
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-5">
        {tab === 'overview' && <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Metric icon={Scale} label="Peso" value={`${latestWeight.toFixed(1)} kg`} detail={`${weightDelta >= 0 ? '+' : ''}${weightDelta.toFixed(1)} kg registrados`} color="emerald" />
            <Metric icon={Flame} label="Calor�as hoy" value={`${formatNumber(caloriesToday)} kcal`} detail={`Meta ${formatNumber(data.profile.calorieTarget)}`} color="amber" />
            <Metric icon={Utensils} label="Prote�na hoy" value={`${proteinToday.toFixed(0)} g`} detail={`Meta ${data.profile.proteinTarget} g`} color="blue" />
            <Metric icon={TrendingUp} label="IMC orientativo" value={bmi ? bmi.toFixed(1) : '-'} detail="�salo solo como referencia" color="violet" />
          </div>
          <div className="grid lg:grid-cols-[1.2fr_0.8fr] gap-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex justify-between items-center"><h3 className="text-sm font-bold text-white">Camino al objetivo</h3><span className="text-xs text-emerald-300">{weightProgress.toFixed(0)}%</span></div>
              <div className="mt-3 h-3 rounded-full bg-black/30 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400" style={{ width: `${weightProgress}%` }} /></div>
              <div className="mt-2 flex justify-between text-[11px] text-gray-400"><span>Inicio {startingWeight.toFixed(1)} kg</span><span>Faltan {Math.max(0, data.profile.targetWeight - latestWeight).toFixed(1)} kg</span><span>Meta {data.profile.targetWeight.toFixed(1)} kg</span></div>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4"><h3 className="text-sm font-bold text-amber-200 flex items-center gap-2"><Target className="w-4 h-4" />Recomendaci�n de hoy</h3><p className="mt-2 text-xs leading-relaxed text-gray-300">{caloriesToday < data.profile.calorieTarget ? `Te faltan aproximadamente ${formatNumber(data.profile.calorieTarget - caloriesToday)} kcal. A�ade una comida densa o un batido.` : proteinToday < data.profile.proteinTarget ? `Vas bien de energ�a. Prioriza ${Math.ceil(data.profile.proteinTarget - proteinToday)} g de prote�na para cerrar el d�a.` : 'Buen d�a: cumpliste energ�a y prote�na. Mant�n la constancia y duerme 7-9 horas.'}</p></div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <QuickAction icon={Dumbbell} title="Arma tu rutina" text="Ejercicios por d�a, series y repeticiones" onClick={() => setTab('workout')} />
            <QuickAction icon={Apple} title="Registra una comida" text="Suma calor�as y prote�na del d�a" onClick={() => setTab('nutrition')} />
            <QuickAction icon={Scale} title="P�sate" text="Observa la tendencia, no un solo d�a" onClick={() => setTab('weight')} />
          </div>
        </>}

        {tab === 'workout' && <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><h3 className="text-lg font-bold text-white">Rutina de ejercicios</h3><p className="text-xs text-gray-400">Distribuye el volumen en 3-4 d�as y aumenta poco a poco las repeticiones o el peso.</p></div><button type="button" onClick={seedWorkout} className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold">Usar plantilla de ganancia</button></div>
          <div className="flex gap-1 overflow-x-auto">{DAYS.map(day => <button key={day.id} type="button" onClick={() => setSelectedDay(day.id)} className={`min-w-12 px-3 py-2 rounded-lg text-xs font-semibold ${selectedDay === day.id ? 'bg-blue-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}><span className="block">{day.short}</span><span className="text-[10px] opacity-70">{data.exercises.filter(item => item.day === day.id).length}</span></button>)}</div>
          <div className="rounded-xl border border-white/10 overflow-hidden"><div className="px-4 py-3 bg-white/[0.04] flex items-center justify-between"><h4 className="text-sm font-bold text-white">{DAYS.find(day => day.id === selectedDay)?.name}</h4><button type="button" onClick={() => setShowExerciseForm(value => !value)} className="flex items-center gap-1 text-xs text-blue-300 hover:text-white"><Plus className="w-3.5 h-3.5" />A�adir ejercicio</button></div>
            {showExerciseForm && <form onSubmit={addExercise} className="p-3 bg-blue-950/20 border-b border-white/10 grid sm:grid-cols-5 gap-2"><input required placeholder="Ejercicio" value={exerciseForm.name} onChange={event => setExerciseForm({ ...exerciseForm, name: event.target.value })} className="sm:col-span-2 input-health" /><input type="number" min="1" placeholder="Series" value={exerciseForm.sets} onChange={event => setExerciseForm({ ...exerciseForm, sets: event.target.value })} className="input-health" /><input placeholder="Reps (8-12)" value={exerciseForm.reps} onChange={event => setExerciseForm({ ...exerciseForm, reps: event.target.value })} className="input-health" /><button className="rounded-lg bg-emerald-600 text-white text-xs font-semibold">Guardar</button><input placeholder="Recomendaci�n opcional" value={exerciseForm.notes} onChange={event => setExerciseForm({ ...exerciseForm, notes: event.target.value })} className="sm:col-span-4 input-health" /><input type="number" min="0" placeholder="Descanso (s)" value={exerciseForm.rest} onChange={event => setExerciseForm({ ...exerciseForm, rest: event.target.value })} className="input-health" /></form>}
            {dayExercises.length === 0 ? <div className="p-8 text-center text-xs text-gray-400">Todav�a no hay ejercicios este d�a. A�ade uno o carga la plantilla de ganancia.</div> : <div className="divide-y divide-white/10">{dayExercises.map(exercise => <div key={exercise.id} className="p-4 flex items-start gap-3"><div className="w-9 h-9 rounded-lg bg-blue-500/15 text-blue-300 flex items-center justify-center shrink-0"><Dumbbell className="w-4 h-4" /></div><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">{exercise.name}</p><p className="text-xs text-gray-400 mt-1">{exercise.sets} series � {exercise.reps} repeticiones � {exercise.rest}s descanso</p>{exercise.notes && <p className="text-[11px] text-emerald-300/80 mt-1">{exercise.notes}</p>}</div><button type="button" onClick={() => removeItem('exercises', exercise.id)} className="p-1.5 text-gray-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></div>)}</div>}
          </div>
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-4 text-xs text-gray-300"><b className="text-emerald-300">Recomendaci�n:</b> empieza con un peso que te permita completar el rango con buena t�cnica. Cuando completes el m�ximo de repeticiones en todas las series, sube 2-5% la carga. Si tienes dolor, det�n el ejercicio y consulta a un profesional.</div>
        </div>}

        {tab === 'nutrition' && <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><h3 className="text-lg font-bold text-white">Alimentaci�n para subir de peso</h3><p className="text-xs text-gray-400">Registra lo que comes para saber cu�nto te falta, sin obsesionarte con la precisi�n.</p></div><div className="flex gap-2"><label className="input-health flex items-center gap-1"><Flame className="w-3.5 h-3.5 text-amber-300" /><input type="number" value={data.profile.calorieTarget} onChange={event => updateProfile('calorieTarget', event.target.value)} className="w-20 bg-transparent outline-none" /> kcal</label><label className="input-health flex items-center gap-1"><Utensils className="w-3.5 h-3.5 text-blue-300" /><input type="number" value={data.profile.proteinTarget} onChange={event => updateProfile('proteinTarget', event.target.value)} className="w-16 bg-transparent outline-none" /> g</label></div></div>
          <div className="grid sm:grid-cols-2 gap-3"><ProgressCard label="Calor�as" value={caloriesToday} target={data.profile.calorieTarget} unit="kcal" color="amber" /><ProgressCard label="Prote�na" value={proteinToday} target={data.profile.proteinTarget} unit="g" color="blue" /></div>
          <form onSubmit={addMeal} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 grid sm:grid-cols-[1.4fr_0.7fr_0.7fr_auto] gap-2"><input required placeholder="�Qu� comiste? (ej. arroz, lentejas y huevos)" value={mealForm.name} onChange={event => setMealForm({ ...mealForm, name: event.target.value })} className="input-health" /><input required type="number" min="0" placeholder="Calor�as" value={mealForm.calories} onChange={event => setMealForm({ ...mealForm, calories: event.target.value })} className="input-health" /><input type="number" min="0" placeholder="Prote�na (g)" value={mealForm.protein} onChange={event => setMealForm({ ...mealForm, protein: event.target.value })} className="input-health" /><button className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"><Plus className="w-4 h-4 inline" /> A�adir</button></form>
          <div className="rounded-xl border border-white/10 divide-y divide-white/10">{todayMeals.length === 0 ? <p className="p-6 text-center text-xs text-gray-400">Registra tu primera comida del d�a para ver el progreso.</p> : todayMeals.map(meal => <div key={meal.id} className="p-3 flex items-center gap-3"><Utensils className="w-4 h-4 text-emerald-300 shrink-0" /><p className="text-sm text-white flex-1">{meal.name}</p><span className="text-xs text-amber-200">{meal.calories} kcal</span><span className="text-xs text-blue-200">{meal.protein} g prot.</span><button type="button" onClick={() => removeItem('meals', meal.id)} className="text-gray-500 hover:text-red-400"><X className="w-3.5 h-3.5" /></button></div>)}</div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-4"><p className="text-sm font-semibold text-amber-200">Ideas f�ciles para sumar energ�a</p><ul className="mt-2 grid sm:grid-cols-2 gap-2 text-xs text-gray-300 list-disc list-inside"><li>Batido: leche, avena, banano, man� y prote�na vegetal.</li><li>A�ade aceite de oliva, aguacate o frutos secos a tus comidas.</li><li>Busca 4-5 comidas; no dependas solo de comida chatarra.</li><li>Tu meta inicial es un super�vit de 300-500 kcal diarios.</li></ul></div>
        </div>}

        {tab === 'weight' && <div className="space-y-4">
          <div><h3 className="text-lg font-bold text-white">Control de peso</h3><p className="text-xs text-gray-400">P�sate 2-4 veces por semana en condiciones parecidas y mira el promedio semanal.</p></div>
          <div className="grid sm:grid-cols-3 gap-3"><Metric icon={Scale} label="�ltimo registro" value={`${latestWeight.toFixed(1)} kg`} detail={recentWeights[0]?.date || 'Sin fecha'} color="emerald" /><Metric icon={TrendingUp} label="Cambio registrado" value={`${weightDelta >= 0 ? '+' : ''}${weightDelta.toFixed(1)} kg`} detail="Desde el primer registro" color="blue" /><Metric icon={Target} label="Falta" value={`${Math.max(0, data.profile.targetWeight - latestWeight).toFixed(1)} kg`} detail={`Objetivo ${data.profile.targetWeight} kg`} color="amber" /></div>
          <form onSubmit={addWeight} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-wrap gap-2"><input type="date" value={weightForm.date} onChange={event => setWeightForm({ ...weightForm, date: event.target.value })} className="input-health" /><input required type="number" step="0.1" min="1" placeholder="Peso en kg" value={weightForm.weight} onChange={event => setWeightForm({ ...weightForm, weight: event.target.value })} className="input-health" /><button className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"><Plus className="w-4 h-4 inline" /> Registrar peso</button></form>
          <div className="rounded-xl border border-white/10 divide-y divide-white/10">{recentWeights.length === 0 ? <p className="p-6 text-center text-xs text-gray-400">A�n no hay registros. A�ade tu peso de hoy para comenzar la tendencia.</p> : recentWeights.slice(0, 12).map(entry => <div key={entry.id} className="p-3 flex items-center gap-3"><CalendarDays className="w-4 h-4 text-gray-400" /><span className="text-xs text-gray-400 w-24">{entry.date}</span><span className="text-sm font-semibold text-white">{entry.weight.toFixed(1)} kg</span><div className="h-1.5 rounded-full bg-white/10 flex-1 overflow-hidden"><div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, (entry.weight / Math.max(1, data.profile.targetWeight)) * 100)}%` }} /></div><button type="button" onClick={() => removeItem('weights', entry.id)} className="text-gray-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></div>)}</div>
          <div className="rounded-xl border border-blue-500/20 bg-blue-500/[0.05] p-4 text-xs text-gray-300"><b className="text-blue-200">C�mo leerlo:</b> una subida razonable suele ser lenta y constante. Si durante 2 semanas no subes, aumenta 150-250 kcal al d�a. Si subes demasiado r�pido y te sientes mal, reduce el super�vit.</div>
        </div>}
      </div>
    </section>
  );
};

const METRIC_COLORS: Record<string, string> = { emerald: 'text-emerald-300', amber: 'text-amber-300', blue: 'text-blue-300', violet: 'text-violet-300' };
const BAR_COLORS: Record<string, string> = { amber: 'bg-amber-500', blue: 'bg-blue-500' };
const Metric: React.FC<{ icon: React.FC<{ className?: string }>; label: string; value: string; detail: string; color: string }> = ({ icon: Icon, label, value, detail, color }) => <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><Icon className={`w-4 h-4 ${METRIC_COLORS[color] || 'text-gray-300'}`} /><p className="mt-2 text-[10px] text-gray-400 uppercase tracking-wide">{label}</p><p className="text-lg font-bold text-white">{value}</p><p className="text-[10px] text-gray-500 truncate">{detail}</p></div>;
const QuickAction: React.FC<{ icon: React.FC<{ className?: string }>; title: string; text: string; onClick: () => void }> = ({ icon: Icon, title, text, onClick }) => <button type="button" onClick={onClick} className="text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] p-3 transition"><Icon className="w-4 h-4 text-emerald-300" /><p className="mt-2 text-xs font-bold text-white">{title}</p><p className="text-[11px] text-gray-400 mt-0.5">{text}</p></button>;
const PROGRESS_TEXT_COLORS: Record<string, string> = { amber: 'text-amber-200', blue: 'text-blue-200' };
const ProgressCard: React.FC<{ label: string; value: number; target: number; unit: string; color: string }> = ({ label, value, target, unit, color }) => <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="flex items-center justify-between"><span className="text-xs text-gray-300">{label}</span><span className={`text-xs ${PROGRESS_TEXT_COLORS[color] || 'text-gray-200'}`}>{formatNumber(value)} / {formatNumber(target)} {unit}</span></div><div className="mt-3 h-2 rounded-full bg-black/30 overflow-hidden"><div className={`h-full rounded-full ${BAR_COLORS[color] || 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (value / Math.max(1, target)) * 100)}%` }} /></div></div>;


